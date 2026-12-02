/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { Catalogos } from './components/Catalogos';
import { AcopioModulo, FinanzasModulo, GobiernoTI, InventarioModulo, ProduccionModulo } from './components/ModulosConSubmenu';
import { GestionMantenimientos } from './components/GestionMantenimientos';
import { ActivosTI } from './components/ActivosTI';
import { ComprobantesVenta } from './components/ComprobantesVenta';
import { ROLES_COMPROBANTES_VENTA } from './lib/documentosVentaCompra';
import { Comercializacion } from './components/Comercializacion';
import { Planillas } from './components/Planillas';
import { SubproductosDespachos } from './components/SubproductosDespachos';
import { Notificaciones } from './components/Notificaciones';
import { Reportes } from './components/Reportes';
import { InicioERP } from './components/InicioERP';
import { EncabezadoPagina } from './components/EncabezadoPagina';
import { IF01Ingreso } from './components/IF01Ingreso';
import { IF02UsuariosRoles } from './components/IF02UsuariosRoles';
import { IF03Bitacora } from './components/IF03Bitacora';
import { GestionSedes } from './components/GestionSedes';
import { MapaInterfacesRol } from './components/MapaInterfacesRol';
import {
  cerrarSesionERP,
  guardarUsuarioYRolesRPC,
  iniciarSesionERP,
  actualizarEstadoNotificacionERP,
  listarHistorialNotificacionesERP,
  listarBitacoraERP,
  listarUsuariosERP,
  obtenerPerfilSesionERP,
} from './lib/supabase';
import {
  NotificacionHistorial,
  EntradaBitacora,
  FormularioUsuarioInput,
  PerfilUsuario,
} from './types/erp';
import { ROLES_CON_NOTIFICACIONES, tienePermisoPorRoles } from './utils/erpRules';
import { RolCodigo } from './types/erp';
import { OfflineStatusBanner } from './components/OfflineStatusBanner';

const permisosVista: Record<string, RolCodigo[]> = {
  SEDES: ['gerente_general'],
  CATALOGOS: ['gerente_operaciones', 'gerente_comercial', 'gerente_finanzas', 'gerente_general'],
  ACOPIO: ['operario', 'gerente_operaciones', 'gerente_general', 'gerente_acopio'],
  PRODUCCION: ['operario', 'gerente_operaciones', 'gerente_general'],
  INVENTARIO: ['operario', 'gerente_operaciones', 'gerente_comercial', 'gerente_general'],
  MANTENIMIENTOS: ['gerente_operaciones', 'gerente_comercial', 'gerente_finanzas', 'gerente_general', 'gerente_ti'],
  ACTIVOS_TI: ['gerente_operaciones', 'gerente_comercial', 'gerente_finanzas', 'gerente_general', 'gerente_ti'],
  COMPROBANTES_VENTA: ROLES_COMPROBANTES_VENTA,
  COMERCIALIZACION: ['gerente_operaciones', 'gerente_comercial', 'gerente_general'],
  FINANZAS_COBRANZA: ['gerente_comercial', 'gerente_finanzas', 'gerente_general', 'gerente_operaciones'],
  GOBIERNO_TI: ['gerente_general', 'gerente_operaciones', 'gerente_finanzas', 'gerente_comercial', 'gerente_acopio', 'gerente_ti'],
  PLANILLAS: ['gerente_finanzas', 'gerente_general'],
  SUBPRODUCTOS_DESPACHOS: ['operario', 'gerente_operaciones', 'gerente_finanzas', 'gerente_general'],
  NOTIFICACIONES: ROLES_CON_NOTIFICACIONES,
};

function VistaAccesoDenegado() {
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
      <h2 className="text-xl font-bold text-red-900">Acceso no autorizado</h2>
      <p className="mt-2 text-sm text-red-800">
        Tu rol actual no tiene permisos para consultar este módulo.
      </p>
    </div>
  );
}

function puedeVerVista(interfaz: string, roles: RolCodigo[]): boolean {
  const requeridos = permisosVista[interfaz];
  return !requeridos || tienePermisoPorRoles(roles, requeridos);
}

export default function App() {
  const [usuarioActual, setUsuarioActual] = useState<PerfilUsuario | null>(null);
  const [sesionCargada, setSesionCargada] = useState(false);
  const [usuarios, setUsuarios] = useState<PerfilUsuario[]>([]);
  const [bitacora, setBitacora] = useState<EntradaBitacora[]>([]);
  const [avisos, setAvisos] = useState<NotificacionHistorial[]>([]);
  const [cargandoAvisos, setCargandoAvisos] = useState(false);
  const [actualizandoAviso, setActualizandoAviso] = useState(false);
  const [errorAvisos, setErrorAvisos] = useState<string | null>(null);
  const revisionAvisos = useRef(0);
  const cambioAviso = useRef<number | null>(null);
  const [activoMantenimiento, setActivoMantenimiento] = useState<string | null>(null);
  const [interfazActiva, setInterfazActiva] = useState<string>('CATALOGOS');
  const [temaOscuro, setTemaOscuro] = useState<boolean>(() =>
    window.localStorage.getItem('molino-caral-tema') === 'oscuro'
  );
  const [panelLateralAbierto, setPanelLateralAbierto] = useState(true);

  useEffect(() => {
    document.documentElement.dataset.theme = temaOscuro ? 'dark' : 'light';
    window.localStorage.setItem('molino-caral-tema', temaOscuro ? 'oscuro' : 'claro');
  }, [temaOscuro]);

  useEffect(() => {
    obtenerPerfilSesionERP()
      .then((perfil) => {
        setUsuarioActual(perfil);
        if (perfil) {
          setInterfazActiva(
            'INICIO'
          );
        }
      })
      .finally(() => setSesionCargada(true));
  }, []);

  // Cargar datos iniciales sincronizados
  const recargarDatos = async (actor: PerfilUsuario) => {
    try {
      setUsuarios(await listarUsuariosERP());

      if (actor.roles.includes('gerente_general')) {
        const listaBit = await listarBitacoraERP(actor);
        setBitacora(listaBit);
      }
    } catch {
      // Conservar estado previo si ocurre un error transitorio
    }
  };

  useEffect(() => {
    if (usuarioActual) {
      void recargarDatos(usuarioActual);
    }
  }, [usuarioActual]);

  const manejarIniciarSesion = async (
    email: string,
    password: string,
    recordar: boolean
  ) => {
    const autenticado = await iniciarSesionERP(email, password, recordar);
    setUsuarioActual(autenticado);
    setInterfazActiva(
      'INICIO'
    );
    await recargarDatos(autenticado);
  };

  const manejarGuardarUsuario = async (input: FormularioUsuarioInput) => {
    if (!usuarioActual) {
      throw new Error('Debes iniciar sesión para administrar usuarios.');
    }
    const guardado = await guardarUsuarioYRolesRPC(input, usuarioActual);
    const listaActualizada = await listarUsuariosERP();
    setUsuarios(listaActualizada);

    if (guardado.id === usuarioActual.id) {
      setUsuarioActual(guardado);
    }
    if (usuarioActual.roles.includes('gerente_general')) {
      const listaBit = await listarBitacoraERP(usuarioActual);
      setBitacora(listaBit);
    }
  };

  const cargarAvisos = useCallback(async (silencioso = false) => {
    if (!usuarioActual || cambioAviso.current !== null) return;
    const revision = ++revisionAvisos.current;
    if (!silencioso) setCargandoAvisos(true);
    try {
      const datos = await listarHistorialNotificacionesERP(usuarioActual);
      if (revision === revisionAvisos.current) {
        setAvisos(datos);
        setErrorAvisos(null);
      }
    } catch (err) {
      if (revision === revisionAvisos.current) {
        setErrorAvisos(err instanceof Error ? err.message : 'No se pudieron cargar las notificaciones.');
      }
    } finally {
      if (revision === revisionAvisos.current) setCargandoAvisos(false);
    }
  }, [usuarioActual]);

  useEffect(() => {
    setAvisos([]);
    setErrorAvisos(null);
    setActualizandoAviso(false);
    if (!usuarioActual) return;
    void cargarAvisos();
    const actualizar = () => { if (!document.hidden) void cargarAvisos(true); };
    const intervalo = window.setInterval(actualizar, 60_000);
    document.addEventListener('visibilitychange', actualizar);
    return () => {
      revisionAvisos.current += 1;
      cambioAviso.current = null;
      window.clearInterval(intervalo);
      document.removeEventListener('visibilitychange', actualizar);
    };
  }, [usuarioActual, cargarAvisos]);

  const cambiarEstadoAviso = async (aviso: NotificacionHistorial, leido: boolean) => {
    if (!usuarioActual || cambioAviso.current !== null) return;
    const revision = ++revisionAvisos.current;
    cambioAviso.current = revision;
    setCargandoAvisos(false);
    setActualizandoAviso(true);
    setErrorAvisos(null);
    try {
      const datos = await actualizarEstadoNotificacionERP(aviso.origen, aviso.id, usuarioActual, leido);
      if (revision === revisionAvisos.current) setAvisos(datos);
    } catch (err) {
      if (revision === revisionAvisos.current) {
        setErrorAvisos(err instanceof Error ? err.message : 'No se pudo actualizar la notificación.');
      }
    } finally {
      if (cambioAviso.current === revision) {
        cambioAviso.current = null;
        setActualizandoAviso(false);
      }
    }
  };

  const manejarCerrarSesion = async () => {
    await cerrarSesionERP();
    setUsuarioActual(null);
    setUsuarios([]);
    setBitacora([]);
    setAvisos([]);
    setInterfazActiva('CATALOGOS');
  };

  const cambiarAGerenteGeneral = () => {
    setInterfazActiva('INICIO');
  };

  if (!sesionCargada) {
    return <div className="min-h-screen bg-[#FFFDF7]" />;
  }

  if (!usuarioActual) {
    return (
      <div className="min-h-screen bg-[#FFFDF7] px-4">
        <OfflineStatusBanner sesionActiva={false} />
        <IF01Ingreso onIniciarSesion={manejarIniciarSesion} />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFDF7] text-stone-900 pb-8">
      {/* Barra Superior con contador de Avisos (Regla 9) */}
      <TopBar
        usuarioActual={usuarioActual}
        interfazActiva={interfazActiva}
        onCambiarInterfaz={(codigo) => { setActivoMantenimiento(null); setInterfazActiva(codigo); }}
        avisosUsuario={avisos}
        errorAvisos={errorAvisos}
        cargandoAvisos={cargandoAvisos}
        actualizandoAviso={actualizandoAviso}
        onActualizarAvisos={cargarAvisos}
        onMarcarAvisoLeido={(aviso) => void cambiarEstadoAviso(aviso, true)}
        onCerrarSesion={manejarCerrarSesion}
        temaOscuro={temaOscuro}
        onCambiarTema={() => setTemaOscuro((actual) => !actual)}
        panelLateralAbierto={panelLateralAbierto}
        onCambiarPanelLateral={() => setPanelLateralAbierto((actual) => !actual)}
      />
      <OfflineStatusBanner />

      {/* Contenedor Principal */}
      <main
        className={`flex-1 w-full mx-auto px-4 sm:px-6 py-6 transition-[padding] duration-200 ${
          panelLateralAbierto ? 'lg:pl-[19rem]' : ''
        }`}
      >
        <EncabezadoPagina
          interfazActiva={interfazActiva}
        />

        {interfazActiva === 'INICIO' && (
          <InicioERP usuarioActual={usuarioActual} onIrAInterfaz={setInterfazActiva} />
        )}

        {interfazActiva === 'IF-02' && (
          <IF02UsuariosRoles
            usuarioActual={usuarioActual}
            usuarios={usuarios}
            onGuardarUsuario={manejarGuardarUsuario}
            onCambiarAGerenteGeneral={cambiarAGerenteGeneral}
            onIrABitacora={() => setInterfazActiva('IF-03')}
          />
        )}

        {interfazActiva === 'IF-03' && (
          <IF03Bitacora
            usuarioActual={usuarioActual}
            registrosBitacora={bitacora}
            onCambiarAGerenteGeneral={cambiarAGerenteGeneral}
          />
        )}

        {interfazActiva === 'SEDES' && (
          puedeVerVista('SEDES', usuarioActual.roles)
            ? <GestionSedes usuarioActual={usuarioActual} />
            : <VistaAccesoDenegado />
        )}

        {interfazActiva === 'MAPA-ROLES' && (
          <MapaInterfacesRol
            usuarioActual={usuarioActual}
            onIrAInterfaz={setInterfazActiva}
          />
        )}

        {interfazActiva === 'CATALOGOS' && (puedeVerVista('CATALOGOS', usuarioActual.roles) ? <Catalogos usuarioActual={usuarioActual} /> : <VistaAccesoDenegado />)}
        {interfazActiva === 'ACOPIO' && (puedeVerVista('ACOPIO', usuarioActual.roles) ? <AcopioModulo key={usuarioActual.id} usuarioActual={usuarioActual} /> : <VistaAccesoDenegado />)}
        {interfazActiva === 'PRODUCCION' && (puedeVerVista('PRODUCCION', usuarioActual.roles) ? <ProduccionModulo key={usuarioActual.id} usuarioActual={usuarioActual} /> : <VistaAccesoDenegado />)}
        {interfazActiva === 'INVENTARIO' && (puedeVerVista('INVENTARIO', usuarioActual.roles) ? <InventarioModulo key={usuarioActual.id} usuarioActual={usuarioActual} /> : <VistaAccesoDenegado />)}
        {interfazActiva === 'ACTIVOS_TI' && (puedeVerVista('ACTIVOS_TI', usuarioActual.roles) ? <ActivosTI usuarioActual={usuarioActual} onProgramarMantenimiento={(id) => {
          setActivoMantenimiento(id);
          setInterfazActiva('MANTENIMIENTOS');
        }} /> : <VistaAccesoDenegado />)}
        {interfazActiva === 'MANTENIMIENTOS' && (puedeVerVista('MANTENIMIENTOS', usuarioActual.roles)
          ? <GestionMantenimientos key={activoMantenimiento ?? 'agenda'} usuarioId={usuarioActual.id} activoInicial={activoMantenimiento} />
          : <VistaAccesoDenegado />)}
        {interfazActiva === 'COMERCIALIZACION' && (puedeVerVista('COMERCIALIZACION', usuarioActual.roles) ? <Comercializacion usuarioActual={usuarioActual} onVerComprobantes={() => setInterfazActiva('COMPROBANTES_VENTA')} /> : <VistaAccesoDenegado />)}
        {interfazActiva === 'COMPROBANTES_VENTA' && (puedeVerVista('COMPROBANTES_VENTA', usuarioActual.roles) ? <ComprobantesVenta /> : <VistaAccesoDenegado />)}
        {interfazActiva === 'FINANZAS_COBRANZA' && (puedeVerVista('FINANZAS_COBRANZA', usuarioActual.roles) ? <FinanzasModulo key={usuarioActual.id} usuarioActual={usuarioActual} /> : <VistaAccesoDenegado />)}
        {interfazActiva === 'SUBPRODUCTOS_DESPACHOS' && (puedeVerVista('SUBPRODUCTOS_DESPACHOS', usuarioActual.roles) ? <SubproductosDespachos usuarioActual={usuarioActual} /> : <VistaAccesoDenegado />)}
        {interfazActiva === 'NOTIFICACIONES' && (puedeVerVista('NOTIFICACIONES', usuarioActual.roles) ? (
          <Notificaciones
            avisos={avisos}
            cargando={cargandoAvisos}
            actualizando={actualizandoAviso}
            error={errorAvisos}
            onActualizar={cargarAvisos}
            onCambiarEstado={cambiarEstadoAviso}
          />
        ) : <VistaAccesoDenegado />)}
        {interfazActiva === 'REPORTES' && <Reportes usuarioActual={usuarioActual} />}
        {interfazActiva === 'GOBIERNO_TI' && (puedeVerVista('GOBIERNO_TI', usuarioActual.roles) ? <GobiernoTI key={usuarioActual.id} usuarioActual={usuarioActual} /> : <VistaAccesoDenegado />)}
        {interfazActiva === 'PLANILLAS' && (puedeVerVista('PLANILLAS', usuarioActual.roles) ? <Planillas key={usuarioActual.id} usuarioActual={usuarioActual} /> : <VistaAccesoDenegado />)}

        {!['INICIO', 'IF-02', 'IF-03', 'SEDES', 'MAPA-ROLES', 'CATALOGOS', 'ACOPIO', 'PRODUCCION', 'INVENTARIO', 'ACTIVOS_TI', 'MANTENIMIENTOS', 'COMERCIALIZACION', 'COMPROBANTES_VENTA', 'FINANZAS_COBRANZA', 'SUBPRODUCTOS_DESPACHOS', 'NOTIFICACIONES', 'REPORTES', 'PLANILLAS', 'GOBIERNO_TI'].includes(interfazActiva) && (
          <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
            <h2 className="text-xl font-bold text-stone-900">Módulo en preparación</h2>
            <p className="mt-2 text-sm text-stone-600">
              Esta sección se habilitará con sus operaciones y datos reales de Supabase.
            </p>
          </div>
        )}
      </main>

    </div>
  );
}
