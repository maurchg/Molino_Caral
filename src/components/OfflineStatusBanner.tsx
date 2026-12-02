import React, { useEffect, useState } from 'react';
import { CloudOff, RefreshCw, Wifi } from 'lucide-react';
import { contarEnviosPendientes } from '../lib/offlineDrafts';
import { sincronizarOperacionesOffline } from '../lib/supabase';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface OfflineStatusBannerProps {
  sesionActiva?: boolean;
}

export const OfflineStatusBanner: React.FC<OfflineStatusBannerProps> = ({ sesionActiva = true }) => {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [pendientes, setPendientes] = useState(0);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    let sincronizando = false;
    const actualizar = () => {
      setOnline(navigator.onLine);
      void contarEnviosPendientes().then(setPendientes);
      if (navigator.onLine && !sincronizando) {
        sincronizando = true;
        void sincronizarOperacionesOffline()
          .catch(() => undefined)
          .finally(() => {
            sincronizando = false;
            void contarEnviosPendientes().then(setPendientes);
          });
      }
    };
    const capturarInstalacion = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('online', actualizar);
    window.addEventListener('offline', actualizar);
    window.addEventListener('beforeinstallprompt', capturarInstalacion);
    window.addEventListener('storage', actualizar);
    window.addEventListener('caral-offline-queue-change', actualizar);
    actualizar();
    return () => {
      window.removeEventListener('online', actualizar);
      window.removeEventListener('offline', actualizar);
      window.removeEventListener('beforeinstallprompt', capturarInstalacion);
      window.removeEventListener('storage', actualizar);
      window.removeEventListener('caral-offline-queue-change', actualizar);
    };
  }, []);

  const instalar = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const sincronizar = async () => {
    const confirmar = window.confirm(
      'Algunas operaciones tuvieron un corte de conexión ambiguo. Si el servidor alcanzó a procesarlas antes del corte, reenviarlas podría duplicar el registro. ¿Deseas reintentar las pendientes?'
    );
    if (!confirmar) return;
    await sincronizarOperacionesOffline(true);
    setPendientes(await contarEnviosPendientes());
  };

  if (online && pendientes === 0 && !installPrompt) return null;

  return (
    <div className={`mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm sm:mx-6 ${
      online
        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
        : 'border-amber-300 bg-amber-50 text-amber-950'
    }`} role="status">
      <div className="flex items-center gap-2">
        {online ? <Wifi className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />}
        <span>
          {online
            ? pendientes > 0
              ? `Conexión restaurada. Hay ${pendientes} operación${pendientes === 1 ? '' : 'es'} pendiente${pendientes === 1 ? '' : 's'} de sincronización.`
              : 'ERP listo para instalar en este dispositivo.'
            : sesionActiva
              ? 'Modo sin conexión activo. Puedes abrir el ERP y trabajar con los datos y borradores almacenados.'
              : 'Sin conexión. Solo podrás entrar con una sesión iniciada previamente en este dispositivo.'}
        </span>
      </div>
      <div className="flex items-center gap-2">
        {pendientes > 0 && online && (
          <button type="button" onClick={() => void sincronizar()} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-emerald-300 px-3 font-semibold hover:bg-emerald-100">
            <RefreshCw className="h-4 w-4" /> Sincronizar
          </button>
        )}
        {installPrompt && (
          <button type="button" onClick={() => void instalar()} className="min-h-9 rounded-lg bg-[#197348] px-3 font-semibold text-white hover:bg-[#145b39]">
            Instalar ERP
          </button>
        )}
      </div>
    </div>
  );
};
