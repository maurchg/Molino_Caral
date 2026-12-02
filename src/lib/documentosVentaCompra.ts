import type { RolCodigo } from '../types/erp';
import { supabase } from './supabase';
import { esFalloDeConexion } from './offlineDrafts';

export type TipoDocumentoVenta = 'COMPROBANTE_INTERNO' | 'NOTA_PEDIDO' | 'ANULACION';
export type EstadoDocumentoVenta = 'EMITIDO' | 'ANULADO';
export const ROLES_COMPROBANTES_VENTA: RolCodigo[] = [
  'gerente_comercial', 'gerente_finanzas', 'gerente_operaciones', 'gerente_general',
];
export type TipoComprobanteProveedor =
  | 'FACTURA'
  | 'BOLETA'
  | 'NOTA_CREDITO'
  | 'NOTA_DEBITO'
  | 'GUIA_REMISION'
  | 'OTRO';
export type EstadoComprobanteProveedor = 'REGISTRADO' | 'ANULADO';

export interface DocumentoInternoVenta {
  id: string;
  pedido_venta_id: string;
  tipo: TipoDocumentoVenta;
  serie: string;
  correlativo: number;
  fecha_emision: string;
  cliente_nombre: string;
  cliente_documento: string | null;
  moneda: string;
  importe_total: number;
  observaciones: string | null;
  estado: EstadoDocumentoVenta;
  motivo_anulacion: string | null;
  documento_origen_id: string | null;
  datos_snapshot: {
    pedido_numero: string;
    pedido_fecha: string;
    cliente: {
      nombre: string;
      documento: string | null;
      destino: string | null;
      telefono: string | null;
    };
    lineas: Array<{
      producto: string;
      presentacion: string;
      calibracion: string;
      sacos: number;
      kg: number;
      precio_unitario: number;
      subtotal: number;
    }>;
    observaciones_pedido: string | null;
    documento_origen?: {
      tipo: string;
      serie: string;
      correlativo: number;
    };
    motivo_anulacion?: string;
  };
  creado_por: string;
  creado_en: string;
  anulado_por: string | null;
  anulado_en: string | null;
}

export interface ComprobanteProveedor {
  id: string;
  lote_cascara_id: string;
  codigo_lote: string;
  agricultor_id: string | null;
  proveedor_nombre: string;
  proveedor_documento: string | null;
  tipo: TipoComprobanteProveedor;
  serie: string;
  numero: string;
  fecha_emision: string;
  moneda: string;
  importe_total: number;
  observaciones: string | null;
  archivo_path: string;
  estado: EstadoComprobanteProveedor;
  motivo_anulacion: string | null;
  documento_origen_id: string | null;
  creado_en: string;
  creado_por: string;
  anulado_en: string | null;
  anulado_por: string | null;
}

export interface ComprobanteProveedorInput {
  loteId: string;
  agricultorId: string | null;
  proveedorNombre: string;
  proveedorDocumento: string | null;
  tipo: TipoComprobanteProveedor;
  serie: string;
  numero: string;
  fechaEmision: string;
  moneda: string;
  importeTotal: number;
  observaciones: string | null;
  archivo: File;
  documentoOrigenId: string | null;
}

function exigirSupabase(): NonNullable<typeof supabase> {
  if (!supabase) throw new Error('Supabase no está configurado.');
  return supabase;
}

export function validarDocumentoProveedor(documento: string | null): string | null {
  if (!documento?.trim()) return null;
  const normalizado = documento.trim();
  if (!/^\d+$/.test(normalizado)) return 'El documento del proveedor debe contener solo números.';
  if (normalizado.length !== 8 && normalizado.length !== 11) {
    return 'El documento debe ser un DNI de 8 dígitos o un RUC de 11 dígitos.';
  }
  return null;
}

export function validarArchivoProveedor(archivo: File): string | null {
  const permitidos = ['application/pdf', 'image/jpeg', 'image/png'];
  if (!permitidos.includes(archivo.type)) return 'Adjunta un PDF, JPG o PNG.';
  if (archivo.size > 10 * 1024 * 1024) return 'El archivo no puede superar 10 MB.';
  return null;
}

export async function emitirDocumentoInternoVenta(
  pedidoId: string,
  tipo: Exclude<TipoDocumentoVenta, 'ANULACION'> = 'COMPROBANTE_INTERNO'
): Promise<string> {
  const { data, error } = await exigirSupabase().rpc('rpc_emitir_documento_interno_venta', {
    p_pedido_id: pedidoId,
    p_tipo: tipo,
    p_observaciones: null,
  });
  if (error) throw new Error(error.message);
  if (typeof data !== 'string') throw new Error('El servidor no devolvió el identificador del documento.');
  return data;
}

export async function listarDocumentosInternosVenta(
  pedidoId: string
): Promise<DocumentoInternoVenta[]> {
  const { data, error } = await exigirSupabase()
    .from('documentos_internos_venta')
    .select('*')
    .eq('pedido_venta_id', pedidoId)
    .order('creado_en', { ascending: false });
  if (error) throw new Error(`No se pudo cargar el historial de documentos: ${error.message}`);
  return (data || []) as DocumentoInternoVenta[];
}

export interface FiltrosComprobantesVenta {
  buscar: string;
  estado: EstadoDocumentoVenta | '';
  desde: string;
  hasta: string;
}

const columnasHistorial = 'id, serie, correlativo, fecha_emision, cliente_nombre, cliente_documento, moneda, importe_total, estado, pedido_numero:datos_snapshot->>pedido_numero';

export interface ComprobanteVentaListado extends Pick<DocumentoInternoVenta,
  'id' | 'serie' | 'correlativo' | 'fecha_emision' | 'cliente_nombre' | 'cliente_documento' | 'moneda' | 'importe_total' | 'estado'
> {
  pedido_numero: string | null;
}

export function folioDocumentoVenta(documento: Pick<DocumentoInternoVenta, 'serie' | 'correlativo'>): string {
  return `${documento.serie}-${String(documento.correlativo).padStart(8, '0')}`;
}

export async function listarHistorialComprobantesVenta(
  filtros: FiltrosComprobantesVenta,
  pagina: number,
  tamanoPagina: number,
  signal: AbortSignal
): Promise<{ filas: ComprobanteVentaListado[]; total: number }> {
  const inicio = (pagina - 1) * tamanoPagina;
  let query = exigirSupabase()
    .from('documentos_internos_venta')
    .select(columnasHistorial, { count: 'exact' })
    .eq('tipo', 'COMPROBANTE_INTERNO')
    .order('fecha_emision', { ascending: false })
    .order('id', { ascending: false })
    .range(inicio, inicio + tamanoPagina - 1);

  if (filtros.estado) query = query.eq('estado', filtros.estado);
  if (filtros.desde) query = query.gte('fecha_emision', filtros.desde + 'T00:00:00');
  if (filtros.hasta) {
    const diaSiguiente = new Date(filtros.hasta + 'T00:00:00Z');
    diaSiguiente.setUTCDate(diaSiguiente.getUTCDate() + 1);
    query = query.lt('fecha_emision', diaSiguiente.toISOString().slice(0, 19));
  }

  const buscar = filtros.buscar.trim();
  if (buscar) {
    const limpio = buscar.replace(/[\\%_]/g, '\\$&');
    const patron = `"%${limpio.replace(/["\\]/g, '\\$&')}%"`;
    const condiciones = [
      `cliente_nombre.ilike.${patron}`,
      `cliente_documento.ilike.${patron}`,
      `datos_snapshot->>pedido_numero.ilike.${patron}`,
      `serie.ilike.${patron}`,
    ];
    const folio = /^(?:([A-Z0-9-]{1,10})-)?(\d+)$/i.exec(buscar);
    const correlativo = Number(folio?.[2]);
    if (folio && correlativo > 0 && correlativo <= 2147483647) {
      condiciones.push(folio[1]
        ? `and(serie.eq.${folio[1].toUpperCase()},correlativo.eq.${correlativo})`
        : `correlativo.eq.${correlativo}`);
    }
    query = query.or(condiciones.join(','));
  }

  const { data, count, error } = await query.abortSignal(signal);
  if (error) throw new Error(`No se pudo consultar el historial: ${error.message}`);
  return { filas: (data ?? []) as ComprobanteVentaListado[], total: count ?? 0 };
}

export async function obtenerComprobanteVenta(id: string): Promise<DocumentoInternoVenta> {
  const { data, error } = await exigirSupabase()
    .from('documentos_internos_venta').select('*').eq('tipo', 'COMPROBANTE_INTERNO').eq('id', id).single();
  if (error) throw new Error(`No se pudo recuperar el comprobante: ${error.message}`);
  return data as DocumentoInternoVenta;
}

export async function anularDocumentoInternoVenta(
  documentoId: string,
  motivo: string
): Promise<string> {
  const { data, error } = await exigirSupabase().rpc('rpc_anular_documento_interno_venta', {
    p_documento_id: documentoId,
    p_motivo: motivo,
  });
  if (error) throw new Error(error.message);
  if (typeof data !== 'string') throw new Error('El servidor no devolvió el documento de anulación.');
  return data;
}

export async function listarComprobantesProveedor(
  desde: string,
  hasta: string,
  proveedor: string | null,
  tipo: TipoComprobanteProveedor | null
): Promise<ComprobanteProveedor[]> {
  const { data, error } = await exigirSupabase().rpc('rpc_listar_comprobantes_proveedor', {
    p_desde: desde,
    p_hasta: hasta,
    p_proveedor: proveedor,
    p_tipo: tipo,
  });
  if (error) throw new Error(error.message);
  return (data || []) as ComprobanteProveedor[];
}

export async function listarComprobantesPorLote(loteId: string): Promise<ComprobanteProveedor[]> {
  const { data, error } = await exigirSupabase()
    .from('comprobantes_proveedor')
    .select('*')
    .eq('lote_cascara_id', loteId)
    .order('fecha_emision', { ascending: false });
  if (error) throw new Error(`No se pudieron cargar los comprobantes del lote: ${error.message}`);
  return (data || []).map((item) => ({ ...item, codigo_lote: '' })) as ComprobanteProveedor[];
}

export async function registrarComprobanteProveedor(
  input: ComprobanteProveedorInput,
  usuarioId: string
): Promise<void> {
  const supabaseClient = exigirSupabase();
  const errorArchivo = validarArchivoProveedor(input.archivo);
  if (errorArchivo) throw new Error(errorArchivo);
  const errorDocumento = validarDocumentoProveedor(input.proveedorDocumento);
  if (errorDocumento) throw new Error(errorDocumento);
  if (!input.proveedorNombre.trim()) throw new Error('Ingresa el nombre del proveedor.');
  if (!/^[A-Za-z0-9-]{1,20}$/.test(input.serie.trim())) {
    throw new Error('La serie debe tener entre 1 y 20 letras, números o guiones.');
  }
  if (!/^[A-Za-z0-9-]{1,30}$/.test(input.numero.trim())) {
    throw new Error('El número debe tener entre 1 y 30 letras, números o guiones.');
  }
  if (!input.fechaEmision || !Number.isFinite(input.importeTotal) || input.importeTotal <= 0) {
    throw new Error('La fecha y un importe mayor que cero son obligatorios.');
  }

  const extensiones: Record<string, string> = {
    'application/pdf': 'pdf',
    'image/jpeg': 'jpg',
    'image/png': 'png',
  };
  const path = `${input.loteId}/${usuarioId}/${crypto.randomUUID()}.${extensiones[input.archivo.type]}`;
  const { error: uploadError } = await supabaseClient.storage
    .from('erp-comprobantes-proveedor')
    .upload(path, input.archivo, { contentType: input.archivo.type, upsert: false });

  const parametrosRegistro = {
    p_lote_cascara_id: input.loteId,
    p_agricultor_id: input.agricultorId,
    p_proveedor_nombre: input.proveedorNombre.trim(),
    p_proveedor_documento: input.proveedorDocumento?.trim() || null,
    p_tipo: input.tipo,
    p_serie: input.serie.trim().toUpperCase(),
    p_numero: input.numero.trim().toUpperCase(),
    p_fecha_emision: input.fechaEmision,
    p_moneda: input.moneda,
    p_importe_total: input.importeTotal,
    p_observaciones: input.observaciones?.trim() || null,
    p_archivo_path: path,
    p_documento_origen_id: input.documentoOrigenId,
  };

  if (uploadError && esFalloDeConexion(new Error(uploadError.message))) {
    await supabaseClient.rpc('rpc_registrar_comprobante_proveedor', parametrosRegistro);
    throw new Error('El archivo y el comprobante quedaron en cola local para sincronizarse en ese orden al recuperar conexión.');
  }
  if (uploadError) throw new Error(`No se pudo subir el archivo: ${uploadError.message}`);

  const { error: registerError } = await supabaseClient.rpc('rpc_registrar_comprobante_proveedor', parametrosRegistro);
  if (registerError) {
    const { error: cleanupError } = await supabaseClient.storage
      .from('erp-comprobantes-proveedor')
      .remove([path]);
    if (cleanupError) {
      throw new Error(
        `No se pudo registrar el comprobante: ${registerError.message}. Además, el archivo temporal no se pudo limpiar: ${cleanupError.message}`
      );
    }
    throw new Error(registerError.message);
  }
}

export async function anularComprobanteProveedor(
  comprobanteId: string,
  motivo: string
): Promise<void> {
  const { error } = await exigirSupabase().rpc('rpc_anular_comprobante_proveedor', {
    p_comprobante_id: comprobanteId,
    p_motivo: motivo,
  });
  if (error) throw new Error(error.message);
}

export async function obtenerUrlComprobanteProveedor(path: string): Promise<string> {
  const { data, error } = await exigirSupabase()
    .storage.from('erp-comprobantes-proveedor')
    .createSignedUrl(path, 300);
  if (error) throw new Error(`No se pudo abrir el archivo: ${error.message}`);
  return data.signedUrl;
}
