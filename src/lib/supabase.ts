// Cliente Supabase y capa de acceso a datos / RPC para el ERP Ligero Molino Caral
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  AVISOS_SEMILLA,
  AREAS_EMPRESA_SEMILLA,
  BITACORA_SEMILLA,
  ROLES_SEMILLA,
  USUARIOS_SEMILLA,
} from '../data/seedData';
import {
  AvisoSistema,
  AreaEmpresa,
  CuentaColaboradorIncidentApp,
  EmpresaIncidentApp,
  EmpresaSedeIncidentApp,
  EntradaBitacora,
  FormularioTecnicoIncidentApp,
  FormularioUsuarioInput,
  GestionSedesIncidentApp,
  GuardarSedeIncidentAppInput,
  NotificacionHistorial,
  PerfilUsuario,
  RolCodigo,
  SedeIncidentApp,
  SucursalIncidentApp,
  TecnicoIncidentApp,
} from '../types/erp';
import { filtrarAvisosParaUsuario, tienePermisoPorRoles } from '../utils/erpRules';
import {
  esFalloDeConexion,
  guardarOperacionPendiente,
  reenviarOperacionesPendientes,
} from './offlineDrafts';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
let recordarSesion = true;

const authStorage = {
  getItem: (key: string) => {
    const storage = recordarSesion ? localStorage : sessionStorage;
    return storage.getItem(key);
  },
  setItem: (key: string, value: string) => {
    const storage = recordarSesion ? localStorage : sessionStorage;
    storage.setItem(key, value);
  },
  removeItem: (key: string) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  },
};

export const tieneSupabaseConfigurado = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl !== 'https://tu-proyecto.supabase.co' &&
    supabaseAnonKey !== 'TU_SUPABASE_ANON_KEY_AQUI' &&
    supabaseUrl.startsWith('http')
);

const fetchSupabaseConOffline: typeof fetch = async (input, init) => {
  const url = typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.toString()
      : input.url;
  const metodo = (init?.method || (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET')).toUpperCase();
  const cabecerasOrigen = init?.headers
    || (typeof input !== 'string' && !(input instanceof URL) ? input.headers : undefined);
  const cabeceras = Object.fromEntries(new Headers(cabecerasOrigen).entries());
  let cuerpo: string | null = typeof init?.body === 'string' ? init.body : null;
  let contentType: string | null = cabeceras['content-type'] || null;
  const esEscrituraSupabase = metodo !== 'GET'
    && metodo !== 'HEAD'
    && (url.includes('/rest/v1/') || url.includes('/functions/v1/') || url.includes('/storage/v1/'));

  const requestCopia = input instanceof Request && !init ? input.clone() : null;
  try {
    return await fetch(input, init);
  } catch (error) {
    if (esEscrituraSupabase) {
      const body = init?.body ?? (typeof input !== 'string' && !(input instanceof URL) ? input.body : null);
      let contenido: ArrayBuffer | null = null;
      if (body && typeof body !== 'string') {
        if (body instanceof ArrayBuffer) {
          contenido = body;
        } else if (body instanceof Uint8Array) {
          const bytes = new Uint8Array(body.byteLength);
          bytes.set(body);
          contenido = bytes.buffer;
        } else if (body instanceof Blob) {
          contenido = await body.arrayBuffer();
        } else if (body instanceof FormData) {
          const solicitudSerializada = new Request(url, { method: metodo, headers: cabeceras, body });
          contenido = await solicitudSerializada.arrayBuffer();
          contentType = solicitudSerializada.headers.get('content-type');
        } else if (body instanceof URLSearchParams) {
          cuerpo = body.toString();
          contentType ||= 'application/x-www-form-urlencoded;charset=UTF-8';
        } else {
          throw new Error('No se pudo guardar el contenido de la solicitud offline. Mantén abierto el formulario y vuelve a intentar.');
        }
      } else if (requestCopia) {
        contenido = await requestCopia.arrayBuffer();
      }
      try {
        await guardarOperacionPendiente(metodo, url, cabeceras, cuerpo, contenido, contentType);
      } catch {
        throw new Error('No se pudo conectar ni guardar la operación en este dispositivo. Mantén abierto el formulario y vuelve a intentar.');
      }
    }
    throw new Error(
      `No se pudo conectar con Supabase. La operación quedó en la cola local y se sincronizará al recuperar conexión.${error instanceof Error ? ` ${error.message}` : ''}`
    );
  }
};

export const supabase: SupabaseClient | null = tieneSupabaseConfigurado
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage },
      global: { fetch: fetchSupabaseConOffline },
    })
  : null;

export async function sincronizarOperacionesOffline(incluirRequierenConfirmacion = false): Promise<number> {
  if (!supabase || typeof navigator !== 'undefined' && !navigator.onLine) return 0;
  const { data, error } = await supabase.auth.getSession();
  const session = data.session;
  if (error || !session?.user.id || !session.access_token) return 0;
  return reenviarOperacionesPendientes(
    session.user.id,
    session.access_token,
    incluirRequierenConfirmacion
  );
}

const STORAGE_KEYS = {
  USUARIOS: 'caral_erp_usuarios_v1',
  BITACORA: 'caral_erp_bitacora_v1',
  AVISOS: 'caral_erp_avisos_v1',
  SESION: 'caral_erp_sesion_v1',
  SIMULAR_FALLO_RED: 'caral_erp_simular_fallo_red_v1',
};

function leerLocal<T>(clave: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(clave);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function guardarLocal<T>(clave: string, valor: T): void {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    // Ignorar error de cuota en ambientes restringidos
  }
}

export function obtenerSimulacionFalloRed(): boolean {
  return leerLocal<boolean>(STORAGE_KEYS.SIMULAR_FALLO_RED, false);
}

export function configurarSimulacionFalloRed(activo: boolean): void {
  guardarLocal(STORAGE_KEYS.SIMULAR_FALLO_RED, activo);
}

function verificarConexionORechazar(): void {
  if (obtenerSimulacionFalloRed()) {
    throw new Error(
      'Fallo de conexión con el servidor (Regla 17). No se perdió lo escrito en el formulario; verifica tu conexión.'
    );
  }
}

/**
 * Obtiene el usuario en sesión actual
 */
export function obtenerSesionActual(): PerfilUsuario | null {
  return leerLocal<PerfilUsuario | null>(STORAGE_KEYS.SESION, USUARIOS_SEMILLA[0]);
}

export function guardarSesionActual(usuario: PerfilUsuario | null): void {
  if (usuario) {
    guardarLocal(STORAGE_KEYS.SESION, usuario);
  } else {
    localStorage.removeItem(STORAGE_KEYS.SESION);
    sessionStorage.removeItem(STORAGE_KEYS.SESION);
  }
}

export function configurarRecordarSesion(recordar: boolean): void {
  recordarSesion = recordar;
}

export async function cerrarSesionERP(): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase no está configurado.');
  }
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error && !esFalloDeConexion(error)) {
    throw new Error(`No se pudo cerrar la sesión: ${error.message}`);
  }
  guardarSesionActual(null);
}

export async function obtenerPerfilSesionERP(): Promise<PerfilUsuario | null> {
  if (!supabase) return null;
  let userId: string | null = null;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData.session;
    userId = session?.user.id || null;
    if (!session || !userId) return null;
    const { data: perfil, error } = await supabase
      .from('perfiles')
      .select('*, usuario_roles!usuario_roles_usuario_id_fkey(roles(codigo))')
      .eq('id', userId)
      .single();
    if (error || !perfil || !perfil.activo) {
      const cached = obtenerSesionActual();
      return cached?.id === userId ? cached : null;
    }

    const roles: RolCodigo[] = (perfil.usuario_roles || [])
      .map((ur: { roles?: { codigo?: RolCodigo } }) => ur.roles?.codigo)
      .filter(Boolean);
    const usuarioAuth = session.user;
    const nombreCompleto =
      perfil.nombre_completo?.trim() ||
      usuarioAuth.user_metadata?.full_name ||
      usuarioAuth.user_metadata?.name ||
      usuarioAuth.email?.split('@')[0] ||
      'Usuario autenticado';
    const usuario = {
      id: perfil.id,
      email: perfil.email,
      nombre_completo: nombreCompleto,
      dni: perfil.dni,
      cargo: perfil.cargo,
      tipo_colaborador: perfil.tipo_colaborador || 'EMPLEADO',
      telefono: perfil.telefono || '',
      activo: perfil.activo,
      roles,
      creado_en: perfil.creado_en,
      actualizado_en: perfil.actualizado_en,
    } as PerfilUsuario;
    guardarSesionActual(usuario);
    return usuario;
  } catch {
    const cached = obtenerSesionActual();
    return userId && cached?.id === userId ? cached : null;
  }
}

/**
 * IF-01: Iniciar sesión por correo y contraseña o cambio rápido de colaborador
 */
export async function iniciarSesionERP(
  email: string,
  password: string,
  recordar = true
): Promise<PerfilUsuario> {
  verificarConexionORechazar();
  if (!supabase) {
    throw new Error(
      'La autenticación no está disponible porque Supabase no está configurado. Define las variables VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.'
    );
  }
  configurarRecordarSesion(recordar);

  const correoNormalizado = email.trim().toLowerCase();

  {
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: correoNormalizado,
      password,
    });
    if (authError) {
      throw new Error(`Error de autenticación Supabase: ${authError.message}`);
    }
    const userId = authData.user?.id;
    if (!userId) {
      throw new Error('Supabase autenticó la solicitud, pero no devolvió un usuario válido.');
    }
    const { data: perfil, error: perfilError } = await supabase
      .from('perfiles')
      .select('*, usuario_roles!usuario_roles_usuario_id_fkey(roles(codigo))')
      .eq('id', userId)
      .single();

    if (perfilError) {
      throw new Error(`No se pudo consultar el perfil del colaborador: ${perfilError.message}`);
    }
    if (!perfil) {
      throw new Error(
        'La autenticación fue correcta, pero no existe un perfil en public.perfiles para este usuario.'
      );
    }

    if (!perfil.activo) {
      throw new Error('Tu cuenta de colaborador está desactivada. Contacta al Gerente General.');
    }

    const rolesExtraidos: RolCodigo[] = (perfil.usuario_roles || [])
      .map((ur: { roles?: { codigo?: RolCodigo } }) => ur.roles?.codigo)
      .filter(Boolean);
    const nombreCompleto =
      perfil.nombre_completo?.trim() ||
      authData.user.user_metadata?.full_name ||
      authData.user.user_metadata?.name ||
      authData.user.email?.split('@')[0] ||
      'Usuario autenticado';

    const usuarioAutenticado: PerfilUsuario = {
      id: perfil.id,
      email: perfil.email,
      nombre_completo: nombreCompleto,
      dni: perfil.dni,
      cargo: perfil.cargo,
      telefono: perfil.telefono || '',
      activo: perfil.activo,
      roles: rolesExtraidos,
      creado_en: perfil.creado_en,
      actualizado_en: perfil.actualizado_en,
    };
    guardarSesionActual(usuarioAutenticado);
    return usuarioAutenticado;
  }

}

export async function solicitarRecuperacionContrasena(email: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase no está configurado; no se puede solicitar la recuperación.');
  }
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: `${window.location.origin}/`,
  });
  if (error) throw new Error(`No se pudo enviar el enlace de recuperación: ${error.message}`);
}

/**
 * IF-02: Listar todos los usuarios y sus roles asignados
 */
export async function listarUsuariosERP(): Promise<PerfilUsuario[]> {
  if (supabase) {
    const [{ data, error }, { data: areas, error: areasError }] = await Promise.all([
      supabase
        .from('perfiles')
        .select('*, usuario_roles!usuario_roles_usuario_id_fkey(roles(codigo))')
        .order('creado_en', { ascending: true }),
      supabase
        .from('perfil_areas')
        .select('usuario_id, area:areas_empresa!perfil_areas_area_id_fkey(codigo)'),
    ]);

    if (error) throw new Error(error.message);
    if (areasError) {
      throw new Error(`No se pudieron cargar las áreas de colaboradores: ${areasError.message}`);
    }
    const areasPorUsuario = new Map<string, string[]>();
    for (const asignacion of areas || []) {
      const relacion = asignacion.area as { codigo?: string } | { codigo?: string }[] | null;
      const codigo = Array.isArray(relacion) ? relacion[0]?.codigo : relacion?.codigo;
      if (!codigo) continue;
      areasPorUsuario.set(asignacion.usuario_id, [
        ...(areasPorUsuario.get(asignacion.usuario_id) || []),
        codigo,
      ]);
    }
    return (data || []).map((row: Record<string, any>) => ({
      id: row.id,
      email: row.email,
      nombre_completo: row.nombre_completo,
      dni: row.dni,
      cargo: row.cargo,
      tipo_colaborador: row.tipo_colaborador || 'EMPLEADO',
      areas_codigos: areasPorUsuario.get(row.id) || [],
      telefono: row.telefono || '',
      activo: row.activo,
      roles: (row.usuario_roles || [])
        .map((ur: { roles?: { codigo?: RolCodigo } }) => ur.roles?.codigo)
        .filter(Boolean),
      creado_en: row.creado_en,
      actualizado_en: row.actualizado_en,
    }));
  }

  return leerLocal<PerfilUsuario[]>(STORAGE_KEYS.USUARIOS, USUARIOS_SEMILLA);
}

export async function listarAreasEmpresaERP(): Promise<AreaEmpresa[]> {
  if (!supabase) {
    return AREAS_EMPRESA_SEMILLA.map((area) => ({ ...area }));
  }
  const { data, error } = await supabase
    .from('areas_empresa')
    .select('id, codigo, nombre, area_padre_id, orden')
    .eq('activa', true)
    .order('orden')
    .order('nombre');
  if (error) throw new Error(`No se pudieron cargar las áreas del molino: ${error.message}`);
  return (data || []) as AreaEmpresa[];
}

/**
 * IF-02: Guardar (crear o actualizar) un colaborador y sus roles mediante RPC transaccional,
 * verificando RLS (solo gerente_general) y disparando trigger automático de bitácora (Regla 15).
 */
export async function guardarUsuarioYRolesRPC(
  input: FormularioUsuarioInput,
  actorActual: PerfilUsuario
): Promise<PerfilUsuario> {
  verificarConexionORechazar();

  // Regla 1 y 2: Verificación estricta de RLS (solo gerente_general)
  if (!tienePermisoPorRoles(actorActual.roles, ['gerente_general'])) {
    throw new Error(
      'Violación de política RLS (Tabla perfiles / usuario_roles): Solo el rol gerente_general puede administrar usuarios y roles.'
    );
  }

  if (supabase && input.id) {
    const email = input.email.trim().toLowerCase();
    const { data, error } = await supabase.functions.invoke('admin-update-user', {
      body: {
        usuario_id: input.id,
        email,
        nombre_completo: input.nombre_completo.trim(),
        dni: input.dni.trim(),
        cargo: input.cargo.trim(),
        telefono: input.telefono.trim(),
        activo: input.activo,
        roles_codigos: input.roles,
        tipo_colaborador: input.tipo_colaborador,
        areas_codigos: input.areas_codigos,
        gestionar_incidentapp: Boolean(input.incidentapp_gestionar),
        incidentapp_activo: input.incidentapp_activo === true,
        rol_incidentapp: input.rol_incidentapp || null,
        empresa_id: input.empresa_id || null,
        sucursal_id: input.sucursal_id || null,
        puede_gestionar_incidentes: input.puede_gestionar_incidentes === true,
      },
    });
    if (error) {
      let detalle = error.message;
      if ('context' in error && error.context instanceof Response) {
        if (error.context.status === 404) {
          detalle = 'La Edge Function admin-update-user no está desplegada en Supabase.';
        } else {
          const respuesta = await error.context.json().catch(() => null);
          if (respuesta?.error) detalle = respuesta.error;
        }
      }
      if (detalle.includes('rpc_actualizar_usuario_y_roles_incidentapp_con_areas_y_datos')) {
        detalle = 'Aplica la migración 54 para habilitar la actualización completa del colaborador.';
      }
      throw new Error(`No se pudo actualizar el colaborador: ${detalle}`);
    }
    if (!data?.actualizado) {
      throw new Error('El servidor no confirmó la actualización del colaborador.');
    }

    const usuariosActualizados = await listarUsuariosERP();
    const actualizado = usuariosActualizados.find((usuario) => usuario.id === input.id);
    if (!actualizado) {
      throw new Error('El colaborador se actualizó, pero no se pudo recuperar el registro.');
    }
    return actualizado;
  }

  if (supabase && !input.id) {
    const { data, error } = await supabase.functions.invoke('admin-create-user', {
      body: {
        email: input.email.trim().toLowerCase(),
        password: input.password,
        nombre_completo: input.nombre_completo.trim(),
        dni: input.dni.trim(),
        cargo: input.cargo.trim(),
        tipo_colaborador: input.tipo_colaborador,
        areas_codigos: input.areas_codigos,
        telefono: input.telefono.trim(),
        activo: input.activo,
        roles: input.roles,
        incidentapp: {
          rol: input.rol_incidentapp,
          empresa_id: input.empresa_id,
          sucursal_id: input.sucursal_id,
          activo: input.incidentapp_activo !== false,
          puede_gestionar_incidentes: input.puede_gestionar_incidentes === true,
        },
      },
    });
    if (error) {
      let detalle = error.message;
      if ('context' in error && error.context instanceof Response) {
        if (error.context.status === 404) {
          detalle =
            'La Edge Function admin-create-user no está desplegada en Supabase. El administrador debe desplegar la función actualizada.';
        }
        const respuesta = await error.context.json().catch(() => null);
        if (respuesta?.error && error.context.status !== 404) detalle = respuesta.error;
      }
      throw new Error(`No se pudo registrar el colaborador: ${detalle}`);
    }
    if (!data?.usuario || !data?.usuario_incidentapp) {
      throw new Error(
        'El servidor no confirmó el alta conjunta del colaborador y su cuenta móvil. El administrador debe actualizar la Edge Function admin-create-user en Supabase.'
      );
    }
    return data.usuario as PerfilUsuario;
  }

  if (!input.id && !supabase) {
    throw new Error(
      'No se puede registrar un colaborador porque Supabase no está configurado. La cuenta debe crearse en Supabase Auth.'
    );
  }

  const usuarios = leerLocal<PerfilUsuario[]>(STORAGE_KEYS.USUARIOS, USUARIOS_SEMILLA);
  const bitacora = leerLocal<EntradaBitacora[]>(STORAGE_KEYS.BITACORA, BITACORA_SEMILLA);
  const ahora = new Date().toISOString();
  const siguienteIdBitacora =
    bitacora.reduce((max, item) => Math.max(max, item.id), 1000) + 1;

  if (input.id) {
    // Actualización de colaborador existente
    const idx = usuarios.findIndex((u) => u.id === input.id);
    if (idx === -1) {
      throw new Error('No se encontró el colaborador a actualizar.');
    }

    const anterior = usuarios[idx];
    const actualizado: PerfilUsuario = {
      ...anterior,
      email: input.email.trim().toLowerCase(),
      nombre_completo: input.nombre_completo.trim(),
      dni: input.dni.trim(),
      cargo: input.cargo.trim(),
      tipo_colaborador: input.tipo_colaborador,
      areas_codigos: [...input.areas_codigos],
      telefono: input.telefono.trim(),
      activo: input.activo,
      roles: [...input.roles],
      actualizado_en: ahora,
    };

    usuarios[idx] = actualizado;
    guardarLocal(STORAGE_KEYS.USUARIOS, usuarios);

    // Trigger automático de Bitácora (Regla 15)
    const nuevaEntrada: EntradaBitacora = {
      id: siguienteIdBitacora,
      usuario_id: actorActual.id,
      usuario_nombre: actorActual.nombre_completo,
      accion: 'UPDATE',
      tabla: 'usuario_roles',
      registro_id: actualizado.id,
      fecha: ahora,
      valor_anterior: {
        nombre_completo: anterior.nombre_completo,
        cargo: anterior.cargo,
        activo: anterior.activo,
        roles: anterior.roles,
      },
      valor_nuevo: {
        nombre_completo: actualizado.nombre_completo,
        cargo: actualizado.cargo,
        activo: actualizado.activo,
        roles: actualizado.roles,
      },
    };
    guardarLocal(STORAGE_KEYS.BITACORA, [nuevaEntrada, ...bitacora]);

    // Si el usuario editado es quien tiene la sesión abierta, sincronizar su sesión
    const sesion = obtenerSesionActual();
    if (sesion && sesion.id === actualizado.id) {
      guardarSesionActual(actualizado);
    }

    return actualizado;
  } else {
    // Creación de nuevo colaborador
    const correoLimpio = input.email.trim().toLowerCase();
    if (usuarios.some((u) => u.email.toLowerCase() === correoLimpio)) {
      throw new Error('Ya existe un colaborador registrado con ese correo electrónico.');
    }
    if (usuarios.some((u) => u.dni === input.dni.trim())) {
      throw new Error('Ya existe un colaborador registrado con ese número de DNI.');
    }

    const nuevoUsuario: PerfilUsuario = {
      id: `usr-${Date.now().toString().slice(-5)}`,
      email: correoLimpio,
      nombre_completo: input.nombre_completo.trim(),
      dni: input.dni.trim(),
      cargo: input.cargo.trim(),
      tipo_colaborador: input.tipo_colaborador,
      areas_codigos: [...input.areas_codigos],
      telefono: input.telefono.trim(),
      activo: input.activo,
      roles: [...input.roles],
      creado_en: ahora,
      actualizado_en: ahora,
    };

    const nuevaLista = [nuevoUsuario, ...usuarios];
    guardarLocal(STORAGE_KEYS.USUARIOS, nuevaLista);

    // Trigger automático de Bitácora (Regla 15)
    const nuevaEntrada: EntradaBitacora = {
      id: siguienteIdBitacora,
      usuario_id: actorActual.id,
      usuario_nombre: actorActual.nombre_completo,
      accion: 'INSERT',
      tabla: 'perfiles',
      registro_id: nuevoUsuario.id,
      fecha: ahora,
      valor_anterior: null,
      valor_nuevo: {
        email: nuevoUsuario.email,
        nombre_completo: nuevoUsuario.nombre_completo,
        dni: nuevoUsuario.dni,
        cargo: nuevoUsuario.cargo,
        activo: nuevoUsuario.activo,
        roles: nuevoUsuario.roles,
      },
    };
    guardarLocal(STORAGE_KEYS.BITACORA, [nuevaEntrada, ...bitacora]);

    return nuevoUsuario;
  }
}

export async function listarEmpresasIncidentApp(): Promise<EmpresaIncidentApp[]> {
  if (!supabase) {
    throw new Error('Supabase no está configurado; no se pueden consultar las empresas móviles.');
  }
  const { data, error } = await supabase
    .from('inc_empresas')
    .select('id, nombre')
    .eq('estado', 'Activa')
    .order('nombre');
  if (error) throw new Error(`No se pudieron cargar las empresas de IncidentApp: ${error.message}`);
  return data || [];
}

export async function listarSucursalesIncidentApp(): Promise<SucursalIncidentApp[]> {
  if (!supabase) {
    throw new Error('Supabase no está configurado; no se pueden consultar las sucursales móviles.');
  }
  const { data, error } = await supabase
    .from('inc_sucursales')
    .select('id, empresa_id, nombre')
    .eq('activa', true)
    .order('nombre');
  if (error) throw new Error(`No se pudieron cargar las sucursales de IncidentApp: ${error.message}`);
  return data || [];
}

export async function listarTecnicosIncidentApp(): Promise<TecnicoIncidentApp[]> {
  if (!supabase) {
    throw new Error('Supabase no está configurado; no se pueden consultar los técnicos móviles.');
  }
  const { data, error } = await supabase
    .from('inc_usuarios')
    .select('id, nombre, correo, empresa_id, sucursal_id, activo, creado_en, actualizado_en')
    .eq('rol', 'TECNICO')
    .order('nombre');
  if (error) {
    throw new Error(`No se pudieron cargar los técnicos móviles: ${error.message}`);
  }
  return data || [];
}

export async function obtenerCuentaColaboradorIncidentApp(
  usuarioId: string
): Promise<CuentaColaboradorIncidentApp | null> {
  if (!supabase) {
    throw new Error('Supabase no está configurado; no se puede consultar el acceso móvil.');
  }
  const { data, error } = await supabase
    .from('inc_usuarios')
    .select('id, empresa_id, sucursal_id, rol, activo, puede_gestionar_incidentes')
    .eq('id', usuarioId)
    .maybeSingle();
  if (error) {
    throw new Error(`No se pudo consultar la cuenta de IncidentApp: ${error.message}`);
  }
  if (!data) return null;
  if (data.rol === 'ADMIN_GLOBAL') {
    if (data.empresa_id || data.sucursal_id) {
      throw new Error('La cuenta móvil ADMIN_GLOBAL debe tener empresa y sucursal vacías.');
    }
  } else if (!['ADMIN_EMPRESA', 'EMPLEADO', 'TECNICO'].includes(data.rol)
      || !data.empresa_id
      || !data.sucursal_id) {
    throw new Error('La cuenta móvil tiene una configuración que no se puede administrar desde este formulario.');
  }
  return {
    id: data.id,
    empresa_id: data.empresa_id,
    sucursal_id: data.sucursal_id,
    rol: data.rol as CuentaColaboradorIncidentApp['rol'],
    activo: data.activo,
    puede_gestionar_incidentes: data.puede_gestionar_incidentes,
  };
}

export async function crearTecnicoIncidentApp(
  input: FormularioTecnicoIncidentApp
): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase no está configurado; no se puede crear el usuario móvil.');
  }
  const { error } = await supabase.functions.invoke('incident-create-user', {
    body: {
      nombre: input.nombre.trim(),
      correo: input.correo.trim().toLowerCase(),
      password: input.password || undefined,
      rol: 'TECNICO',
      empresa_id: input.empresa_id,
      sucursal_id: input.sucursal_id,
      activo: input.activo,
    },
  });
  if (error) {
    let detalle = error.message;
    if ('context' in error && error.context instanceof Response) {
      if (error.context.status === 404) {
        detalle = 'La Edge Function incident-create-user no está desplegada en Supabase.';
      }
      const respuesta = await error.context.json().catch(() => null);
      if (respuesta?.error && error.context.status !== 404) detalle = respuesta.error;
    } else if (error.name === 'FunctionsFetchError') {
      detalle =
        'No se pudo conectar con incident-create-user. Verifica que la función esté desplegada en el proyecto Supabase configurado y que su preflight CORS esté habilitado.';
    }
    throw new Error(`No se pudo crear el usuario técnico móvil: ${detalle}`);
  }
}

export async function actualizarTecnicoIncidentApp(
  id: string,
  input: FormularioTecnicoIncidentApp
): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase no está configurado; no se puede actualizar el usuario técnico móvil.');
  }
  const { data, error } = await supabase.functions.invoke('incident-update-technician', {
    body: {
      usuario_id: id,
      nombre: input.nombre.trim(),
      correo: input.correo.trim().toLowerCase(),
      password: input.password || undefined,
      empresa_id: input.empresa_id,
      sucursal_id: input.sucursal_id,
      activo: input.activo,
    },
  });
  if (error) {
    let detalle = error.message;
    if ('context' in error && error.context instanceof Response) {
      if (error.context.status === 404) {
        detalle = 'La Edge Function incident-update-technician no está desplegada en Supabase.';
      } else {
        const respuesta = await error.context.json().catch(() => null);
        if (respuesta?.error) detalle = respuesta.error;
      }
    } else if (error.name === 'FunctionsFetchError') {
      detalle =
        'No se pudo conectar con incident-update-technician. Verifica que la función esté desplegada y tenga CORS habilitado.';
    }
    throw new Error(`No se pudo actualizar el usuario técnico móvil: ${detalle}`);
  }
  if (!data?.actualizado) {
    throw new Error('El servidor no confirmó la actualización del técnico móvil.');
  }
}

export async function obtenerGestionSedesIncidentApp(
  usuarioId: string
): Promise<GestionSedesIncidentApp> {
  if (!supabase) {
    throw new Error('Supabase no está configurado; no se pueden consultar las sedes.');
  }
  const { data: actor, error: actorError } = await supabase
    .from('inc_usuarios')
    .select('rol, activo')
    .eq('id', usuarioId)
    .maybeSingle();
  if (actorError) {
    throw new Error(`No se pudo validar el acceso a Sedes: ${actorError.message}`);
  }
  if (!actor?.activo || !['ADMIN_GLOBAL', 'ADMIN_EMPRESA'].includes(actor.rol)) {
    throw new Error('Para gestionar sedes, tu cuenta también necesita un rol administrador activo de IncidentApp.');
  }

  const [{ data: empresas, error: empresasError }, { data: sedes, error: sedesError }] = await Promise.all([
    supabase.from('inc_empresas').select('id, nombre, estado').order('nombre'),
    supabase
      .from('inc_sucursales')
      .select('id, empresa_id, nombre, direccion, latitud, longitud, activa, creado_en, actualizado_en')
      .order('nombre'),
  ]);
  if (empresasError) throw new Error(`No se pudieron cargar las empresas: ${empresasError.message}`);
  if (sedesError) throw new Error(`No se pudieron cargar las sedes: ${sedesError.message}`);

  return {
    rol: actor.rol,
    empresas: (empresas || []) as EmpresaSedeIncidentApp[],
    sedes: (sedes || []) as SedeIncidentApp[],
  };
}

export async function guardarSedeIncidentApp(
  input: GuardarSedeIncidentAppInput,
  sedeId?: string
): Promise<SedeIncidentApp> {
  if (!supabase) {
    throw new Error('Supabase no está configurado; no se puede guardar la sede.');
  }
  const columnas = 'id, empresa_id, nombre, direccion, latitud, longitud, activa, creado_en, actualizado_en';
  if (sedeId) {
    const { data, error } = await supabase
      .from('inc_sucursales')
      .update({
        nombre: input.nombre.trim(),
        direccion: input.direccion,
        latitud: input.latitud,
        longitud: input.longitud,
        activa: input.activa,
      })
      .eq('id', sedeId)
      .select(columnas)
      .maybeSingle();
    if (error) {
      if (error.code === '23505') throw new Error('Ya existe una sede con ese nombre en la empresa.');
      throw new Error(`No se pudo actualizar la sede: ${error.message}`);
    }
    if (!data) throw new Error('No se pudo actualizar la sede: no existe o no tienes permisos para modificarla.');
    return data as SedeIncidentApp;
  }

  const { data, error } = await supabase
    .from('inc_sucursales')
    .insert({
      empresa_id: input.empresa_id,
      nombre: input.nombre.trim(),
      direccion: input.direccion,
      latitud: input.latitud,
      longitud: input.longitud,
      activa: input.activa,
    })
    .select(columnas)
    .single();
  if (error) {
    if (error.code === '23505') throw new Error('Ya existe una sede con ese nombre en la empresa.');
    throw new Error(`No se pudo crear la sede: ${error.message}`);
  }
  return data as SedeIncidentApp;
}

/**
 * IF-03: Consultar registros de la bitácora (Exclusivo gerente_general por RLS)
 */
export async function listarBitacoraERP(actorActual: PerfilUsuario): Promise<EntradaBitacora[]> {
  if (!tienePermisoPorRoles(actorActual.roles, ['gerente_general'])) {
    throw new Error(
      'Política RLS (Tabla bitacora): Acceso restringido exclusivamente a Gerencia General.'
    );
  }

  if (supabase) {
    const { data, error } = await supabase
      .from('bitacora')
      .select('*')
      .order('fecha', { ascending: false })
      .limit(200);

    if (error) throw new Error(error.message);
    return (data || []) as EntradaBitacora[];
  }

  return leerLocal<EntradaBitacora[]>(STORAGE_KEYS.BITACORA, BITACORA_SEMILLA);
}

export async function listarHistorialNotificacionesERP(
  usuario: PerfilUsuario
): Promise<NotificacionHistorial[]> {
  if (supabase) {
    const cliente = supabase;
    async function cargarOrigen(origen: NotificacionHistorial['origen']): Promise<NotificacionHistorial[]> {
      const esERP = origen === 'ERP';
      const fecha = esERP ? 'fecha' : 'fecha:creada_en';
      const columnaFecha = esERP ? 'fecha' : 'creada_en';
      const pagina = 500;
      const filas: NotificacionHistorial[] = [];
      for (let inicio = 0; ; inicio += pagina) {
        let query = cliente.from(esERP ? 'avisos' : 'inc_notificaciones')
          .select(`id,tipo,titulo,mensaje,leido,${fecha}`);
        if (!esERP) query = query.eq('usuario_id', usuario.id);
        const { data, error } = await query.order(columnaFecha, { ascending: false })
          .order('id').range(inicio, inicio + pagina - 1);
        if (error) throw new Error(`No se pudo cargar el historial ${esERP ? 'ERP' : 'móvil'}: ${error.message}`);
        const resultados = (data ?? []) as unknown as Omit<NotificacionHistorial, 'origen'>[];
        filas.push(...resultados.map((aviso) => ({ ...aviso, origen })));
        if (resultados.length < pagina) return filas;
      }
    }

    const [avisos, incidentes] = await Promise.all([cargarOrigen('ERP'), cargarOrigen('INCIDENTAPP')]);
    return [...avisos, ...incidentes].sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
  }

  return filtrarAvisosParaUsuario(
    leerLocal<AvisoSistema[]>(STORAGE_KEYS.AVISOS, AVISOS_SEMILLA),
    usuario.roles,
    usuario.id
  )
    .map((aviso) => ({
      id: aviso.id,
      origen: 'ERP' as const,
      tipo: aviso.tipo,
      titulo: aviso.titulo,
      mensaje: aviso.mensaje,
      leido: aviso.leido,
      fecha: aviso.fecha,
    }))
    .sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
}

export async function actualizarEstadoNotificacionERP(
  origen: NotificacionHistorial['origen'],
  avisoId: string,
  usuario: PerfilUsuario,
  leido: boolean
): Promise<NotificacionHistorial[]> {
  if (supabase) {
    let query = supabase
      .from(origen === 'ERP' ? 'avisos' : 'inc_notificaciones')
      .update({ leido })
      .eq('id', avisoId);
    if (origen === 'INCIDENTAPP') {
      query = query.eq('usuario_id', usuario.id);
    }
    const { data, error } = await query.select('id');
    if (error) throw new Error(`No se pudo actualizar la notificación: ${error.message}`);
    if (!data?.length) {
      throw new Error('No se encontró la notificación o no tienes permiso para modificarla.');
    }
    return listarHistorialNotificacionesERP(usuario);
  }

  if (origen === 'INCIDENTAPP') {
    throw new Error('El historial de la aplicación móvil requiere conexión con Supabase.');
  }

  const avisos = leerLocal<AvisoSistema[]>(STORAGE_KEYS.AVISOS, AVISOS_SEMILLA);
  const encontrado = avisos.some((aviso) => aviso.id === avisoId);
  if (!encontrado) throw new Error('No se encontró la notificación.');
  const actualizados = avisos.map((aviso) => (aviso.id === avisoId ? { ...aviso, leido } : aviso));
  guardarLocal(STORAGE_KEYS.AVISOS, actualizados);
  return filtrarAvisosParaUsuario(actualizados, usuario.roles, usuario.id)
    .map((aviso) => ({
      id: aviso.id,
      origen: 'ERP' as const,
      tipo: aviso.tipo,
      titulo: aviso.titulo,
      mensaje: aviso.mensaje,
      leido: aviso.leido,
      fecha: aviso.fecha,
    }))
    .sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
}

export { ROLES_SEMILLA };
