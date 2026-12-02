import { supabase } from './supabase';
import { esFalloDeConexion } from './offlineDrafts';
import type {
  EmpresaConfiguracion, FilaFicha, FichaTrabajador, ConceptoMes, Prestamo, RetencionJudicial, ResumenConceptosMes,
  GoceVacaciones, EntradaCese, ResultadoCese, CeseGuardado, MotivoCese, Prestador, ReciboHonorarios, PeriodoPlanilla, EntregaBoleta,
} from '../types/planillasExtra';

function cliente() {
  if (!supabase) throw new Error('Supabase no está configurado.');
  return supabase;
}
function revisar<T>(r: { data: unknown; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}
export const fechaMes = (mes: string) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error('Periodo inválido.');
  return `${mes}-01`;
};
async function todas<T>(tabla: string, orden = 'id'): Promise<T[]> {
  const filas: T[] = [];
  for (let i = 0; ; i += 500) {
    const { data, error } = await cliente().from(tabla).select('*').order(orden).range(i, i + 499);
    if (error) throw new Error(error.message);
    filas.push(...((data || []) as T[]));
    if ((data || []).length < 500) return filas;
  }
}

// ---------- Empresa ----------
export async function obtenerEmpresa() {
  return revisar<EmpresaConfiguracion | null>(await cliente().from('empresa_configuracion').select('*').maybeSingle());
}
export async function actualizarTasasSeguros(vidaLey: number, sctrSalud: number, sctrPension: number) {
  revisar(await cliente().rpc('rpc_actualizar_tasas_seguros', { p_vida_ley: vidaLey, p_sctr_salud: sctrSalud, p_sctr_pension: sctrPension }));
}

// ---------- C. Ficha ----------
export async function listarFichas() {
  return revisar<FilaFicha[]>(await cliente().rpc('rpc_planilla_fichas')) || [];
}
export async function guardarFicha(colaboradorId: string, ficha: Partial<FichaTrabajador>) {
  revisar(await cliente().rpc('rpc_planilla_guardar_ficha', { p_colaborador_id: colaboradorId, p: ficha }));
}

// ---------- D/E. Conceptos del mes ----------
export async function listarConceptos(mes: string) {
  return revisar<ConceptoMes[]>(await cliente().from('planilla_conceptos').select('*').eq('mes', fechaMes(mes)).order('creado_en')) || [];
}
export async function registrarConcepto(contratoId: string, mes: string, tipo: string, monto: number, detalle: string) {
  revisar(await cliente().rpc('rpc_planilla_registrar_concepto', { p_contrato: contratoId, p_mes: fechaMes(mes), p_tipo: tipo, p_monto: monto, p_detalle: detalle }));
}
export async function anularConcepto(id: string, motivo: string) {
  revisar(await cliente().rpc('rpc_planilla_anular_concepto', { p_id: id, p_motivo: motivo }));
}
export const listarPrestamos = () => todas<Prestamo>('planilla_prestamos', 'creado_en');
export async function registrarPrestamo(contratoId: string, fecha: string, monto: number, cuotas: number, mesInicio: string, motivo: string) {
  revisar(await cliente().rpc('rpc_planilla_registrar_prestamo', { p_contrato: contratoId, p_fecha: fecha, p_monto: monto, p_cuotas: cuotas, p_mes_inicio: fechaMes(mesInicio), p_motivo: motivo }));
}
export async function anularPrestamo(id: string, motivo: string) {
  return revisar<number>(await cliente().rpc('rpc_planilla_anular_prestamo', { p_id: id, p_motivo: motivo }));
}
export async function cuotasPrestamos() {
  return revisar<ConceptoMes[]>(await cliente().from('planilla_conceptos').select('*').eq('tipo', 'PRESTAMO_CUOTA').order('mes')) || [];
}
export const listarRetenciones = () => todas<RetencionJudicial>('planilla_retenciones_judiciales', 'creado_en');
export async function registrarRetencion(contratoId: string, beneficiario: string, expediente: string, tipo: string, valor: number, desde: string) {
  revisar(await cliente().rpc('rpc_planilla_registrar_retencion', { p_contrato: contratoId, p_beneficiario: beneficiario, p_expediente: expediente, p_tipo: tipo, p_valor: valor, p_desde: desde }));
}
export async function finalizarRetencion(id: string, hasta: string) {
  revisar(await cliente().rpc('rpc_planilla_finalizar_retencion', { p_id: id, p_hasta: hasta }));
}
export async function conceptosDelMes(mes: string, contratoId: string) {
  return revisar<ResumenConceptosMes>(await cliente().rpc('rpc_planilla_conceptos_mes', { p_mes: fechaMes(mes), p_contrato: contratoId }));
}

// ---------- F. Beneficios, vacaciones y cese ----------
export async function registrarPagoBeneficio(id: string, fecha: string, banco: string, constancia: string) {
  revisar(await cliente().rpc('rpc_planilla_registrar_pago_beneficio', { p_id: id, p_fecha: fecha, p_banco: banco, p_constancia: constancia }));
}
export const listarVacaciones = () => todas<GoceVacaciones>('planilla_vacaciones_goce', 'desde');
export async function registrarVacaciones(contratoId: string, desde: string, hasta: string, observacion: string) {
  revisar(await cliente().rpc('rpc_planilla_registrar_vacaciones', { p_contrato: contratoId, p_desde: desde, p_hasta: hasta, p_observacion: observacion }));
}
export async function anularVacaciones(id: string) {
  revisar(await cliente().rpc('rpc_planilla_anular_vacaciones', { p_id: id }));
}
export const listarCeses = () => todas<CeseGuardado>('planilla_ceses', 'actualizado_en');
export async function calcularCese(contratoId: string, fecha: string, motivo: MotivoCese, entrada: EntradaCese, guardar = false, huella: string | null = null) {
  return revisar<ResultadoCese>(await cliente().rpc('rpc_planilla_liquidacion_cese', { p_contrato: contratoId, p_fecha: fecha, p_motivo: motivo, p_entrada: entrada, p_guardar: guardar, p_huella: huella }));
}

// ---------- H. Honorarios ----------
export const listarPrestadores = () => todas<Prestador>('prestadores_servicio', 'nombre');
export const listarRecibos = () => todas<ReciboHonorarios>('recibos_honorarios', 'fecha_emision');
export async function guardarPrestador(id: string | null, datos: Record<string, unknown>) {
  return revisar<string>(await cliente().rpc('rpc_guardar_prestador', { p_id: id, p: datos }));
}
export async function registrarRecibo(prestadorId: string, serie: string, numero: string, fecha: string, concepto: string, monto: number, archivo: File | null, usuarioId: string) {
  const c = cliente();
  let path: string | null = null;
  if (archivo) {
    const ext: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
    if (!ext[archivo.type]) throw new Error('El archivo debe ser PDF, JPG o PNG.');
    if (archivo.size > 10 * 1024 * 1024) throw new Error('El archivo supera los 10 MB.');
    path = `${prestadorId}/${usuarioId}/${crypto.randomUUID()}.${ext[archivo.type]}`;
    const { error } = await c.storage.from('erp-recibos-honorarios').upload(path, archivo, { contentType: archivo.type, upsert: false });
    if (error) {
      if (esFalloDeConexion(new Error(error.message))) {
        await c.rpc('rpc_registrar_recibo_honorarios', {
          p_prestador: prestadorId,
          p_serie: serie,
          p_numero: numero,
          p_fecha: fecha,
          p_concepto: concepto,
          p_monto: monto,
          p_archivo_path: path,
        });
        throw new Error('El archivo y el recibo quedaron en cola local para sincronizarse en ese orden al recuperar conexión.');
      }
      throw new Error('No se pudo subir el archivo: ' + error.message);
    }
  }
  const r = await c.rpc('rpc_registrar_recibo_honorarios', { p_prestador: prestadorId, p_serie: serie, p_numero: numero, p_fecha: fecha, p_concepto: concepto, p_monto: monto, p_archivo_path: path });
  if (r.error) {
    if (path) await c.storage.from('erp-recibos-honorarios').remove([path]);
    throw new Error(r.error.message);
  }
  return r.data as { id: string; retencion: number; neto: number; motivo: string };
}
export async function urlRecibo(path: string) {
  const { data, error } = await cliente().storage.from('erp-recibos-honorarios').createSignedUrl(path, 300);
  if (error) throw new Error('No se pudo abrir el archivo: ' + error.message);
  return data.signedUrl;
}
export async function pagarRecibo(id: string, fecha: string, medio: string) {
  revisar(await cliente().rpc('rpc_pagar_recibo_honorarios', { p_id: id, p_fecha: fecha, p_medio: medio }));
}
export async function anularRecibo(id: string, motivo: string) {
  revisar(await cliente().rpc('rpc_anular_recibo_honorarios', { p_id: id, p_motivo: motivo }));
}
export async function pasarAPlanilla(prestadorId: string, colaboradorId: string, fechaIngreso: string) {
  revisar(await cliente().rpc('rpc_pasar_prestador_a_planilla', { p_prestador: prestadorId, p_colaborador: colaboradorId, p_fecha_ingreso: fechaIngreso }));
}

// ---------- I. Cierre y reportes ----------
export async function obtenerPeriodo(mes: string) {
  return revisar<PeriodoPlanilla | null>(await cliente().from('planilla_periodos').select('*').eq('mes', fechaMes(mes)).maybeSingle());
}
export const listarPeriodos = () => todas<PeriodoPlanilla>('planilla_periodos', 'mes');
export async function cerrarPeriodo(mes: string) {
  return revisar<{ trabajadores: number }>(await cliente().rpc('rpc_planilla_cerrar_periodo', { p_mes: fechaMes(mes) }));
}
export async function reabrirPeriodo(mes: string, motivo: string) {
  revisar(await cliente().rpc('rpc_planilla_reabrir_periodo', { p_mes: fechaMes(mes), p_motivo: motivo }));
}
export async function marcarPagado(mes: string, fecha: string) {
  revisar(await cliente().rpc('rpc_planilla_marcar_pagado', { p_mes: fechaMes(mes), p_fecha: fecha }));
}
export const listarEntregas = () => todas<EntregaBoleta>('planilla_boletas_entrega', 'registrado_en');
export async function registrarEntrega(detalleId: string, fecha: string, medio: EntregaBoleta['medio'], observacion: string) {
  revisar(await cliente().rpc('rpc_planilla_registrar_entrega', { p_detalle: detalleId, p_fecha: fecha, p_medio: medio, p_observacion: observacion }));
}
