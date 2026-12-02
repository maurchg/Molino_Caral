# ERP Ligero Molino Caral — Etapa 1 (Chongoyape, Lambayeque)

Sistema web **mobile-first** diseñado para reemplazar cuadernos y hojas de Excel en **Molino Caral** (8 colaboradores). Construido con **React + TypeScript + Vite + Tailwind CSS** y **Supabase (Auth, PostgreSQL, Row Level Security y funciones RPC transaccionales)**.

---

## 1. Cómo conectar con Supabase

1. Crea un proyecto nuevo en [Supabase](https://supabase.com) (región recomendada: South America / São Paulo).
2. En la raíz del proyecto, copia el archivo `.env.example` a `.env`:
   ```bash
   cp .env.example .env
   ```
3. Completa las variables de entorno con las credenciales de tu proyecto (`Settings -> API`):
   ```env
   VITE_SUPABASE_URL="https://tu-proyecto.supabase.co"
   VITE_SUPABASE_ANON_KEY="tu-anon-key-publica"
   ```
   *(Nunca guardes claves reales ni la `service_role` key en el código).*
4. Abre el **SQL Editor** de Supabase y ejecuta, en orden numérico, todos los archivos de `/supabase/migrations/` (01–56 en esta versión). No basta con aplicar solo las primeras seis migraciones; las funciones y permisos de los flujos operativos se agregan en migraciones posteriores. Las primeras seis también están disponibles para copiar desde la pestaña **Migraciones SQL y Guía** de la aplicación:
   - `01_identidad_y_catalogos.sql` — Roles, perfiles, usuario_roles, clientes, agricultores, variedades, productos, presentaciones, equipos y estibas.
   - `02_acopio_produccion_inventario.sql` — Lotes de cáscara (73 kg/saco, 146 kg/fanega), `cotizaciones_compra` separada, lotes de producción (1 sola variedad), salidas, movimientos de inventario, añejamiento y paradas.
   - `03_comercial_finanzas_garita.sql` — Pedidos, calibración, cuotas, cobros con recibo interno, tickets de subproducto al contado, avisos y tabla `bitacora`.
   - `04_vistas_y_funciones_rpc.sql` — Vistas (`stock_por_producto_lote_estiba`, `cartera_clientes`, `rendimiento_por_lote`) y funciones transaccionales (`rpc_actualizar_usuario_y_roles`, `rpc_aprobar_lote_produccion`, `rpc_registrar_cobro_cuota`, `rpc_ajustar_inventario`, `rpc_validar_salida_ticket`).
   - `05_bitacora_triggers_y_rls.sql` — Trigger automático de bitácora inmutable y políticas RLS por rol (incluyendo RLS exclusiva en `cotizaciones_compra` y `bitacora` para `gerente_general`).
   - `06_datos_semilla.sql` — Roles, variedades de Lambayeque (Tinjones, NIR, Ferón, Puntilla), presentaciones (50, 49, 25, 10 y 5 kg), subproductos y los 9 equipos del molino.
   - Para **Subproductos y Despachos**, aplica también `09_integracion_produccion_tickets.sql`, `10_bloqueos_integridad_tickets.sql` y `11_cierre_concurrencia_cobros_stock.sql`; las migraciones posteriores actualizan vistas y permisos por rol. En particular, `37_erp_consulta_despachos_operaciones.sql` habilita las consultas de Operaciones y `39_erp_trazabilidad_produccion_inventario.sql` incorpora los permisos de lectura de salidas aprobadas.
   - `51_colaboradores_sin_rol_erp.sql` — Permite guardar empleados con exactamente un área y sin roles ERP; los gerentes siguen requiriendo al menos un rol. Despliega también la Edge Function `admin-create-user` actualizada.
   - `52_erp_gerente_ti.sql` — Crea el rol Gerente de TI y habilita su acceso a activos, mantenimientos y Gobierno de TI. Despliega también `admin-create-user` actualizado.
   - `53_actualizar_correo_colaborador.sql` — Habilita la actualización sincronizada del correo en Supabase Auth, el perfil ERP y el perfil móvil. Despliega la Edge Function `admin-update-user`.
   - `54_guardar_datos_completos_colaborador.sql` — Guarda también DNI y todos los datos editados del colaborador en una sola transacción. Mantén desplegada `admin-update-user`.
   - `55_corregir_asignacion_inicial_area_ti.sql` — Retira la asignación inicial automática de TI para perfiles sin rol Gerente de TI.
   - `56_reasignar_areas_segun_rol_gerencial.sql` — Asigna a gerentes su área según el rol (Comercial, Acopio, Finanzas u Operaciones) y quita TI a quienes no tienen rol Gerente de TI.
   - Para editar usuarios técnicos independientes de IncidentApp, despliega también la Edge Function `incident-update-technician`.

---

## 2. Cómo probar cada rol (8 colaboradores del Molino Caral)

En la pantalla **IF-01 Ingreso**, puedes iniciar sesión con tu cuenta de Supabase Auth o usar el **Selector Rápido de Colaboradores de Prueba** incluido para validar inmediatamente el menú dinámico, los permisos sumados (Regla 1) y las políticas RLS (Regla 2):

| Colaborador | Correo | Roles Asignados (se suman) | Qué puede ver y probar en Etapa 1 |
| :--- | :--- | :--- | :--- |
| **Carlos Mendoza** | `cmendoza@molinocaral.pe` | `gerente_general` | Acceso total a **IF-02 Usuarios y roles** (crear/editar usuarios y sumar roles) e **IF-03 Bitácora** inmutable, además de avisos de añejado. |
| **Elena Guevara** | `eguevara@molinocaral.pe` | `gerente_general` + `gerente_finanzas` | Ejemplo de **roles sumados**: administra usuarios y bitácora (**IF-02**, **IF-03**) y recibe en la barra superior avisos de `venta_generada` y `cuota_atrasada`. |
| **Segundo Cieza** | `scieza@molinocaral.pe` | `gerente_operaciones` | Ve su menú de Operaciones e Inventario (aprobación de lotes y paradas). Si intenta entrar a **IF-02** o **IF-03**, RLS bloquea el acceso. |
| **Rosa Burga** | `rburga@molinocaral.pe` | `gerente_comercial` | Ve menú Comercial y avisos de `cuota_atrasada`. Sin acceso a `cotizaciones_compra`, **IF-02** ni **IF-03**. |
| **Jorge Tantaleán** | `jtantalean@molinocaral.pe` | `gerente_finanzas` | Ve menú de Finanzas y Caja + avisos de `venta_generada` y `cuota_atrasada`. |
| **Wilmer Díaz** | `wdiaz@molinocaral.pe` | `operario` | Ve menú táctil de Planta (Recepción de cáscara, Producción, Tickets, Garita). Sin acceso a precios de compra ni administración. |
| **Pedro Chafloque** | `pchafloque@molinocaral.pe` | `operario` + `gerente_operaciones` | Ejemplo de **jefe de turno con roles sumados**: registra y aprueba operaciones de planta. |
| **Luis Santisteban** | `lsantisteban@molinocaral.pe` | `operario` | Operario de balanza y garita (valida salida de tickets pagados por otro cajero — Regla 14). |

---

## 3. Resiliencia ante cortes de internet (Regla 17)
El ERP conserva automáticamente los datos de estos formularios operativos en almacenamiento local mientras están abiertos:

- Recepción de arroz cáscara.
- Registro de lotes de producción.
- Programación de mantenimientos.

Si el envío falla por pérdida de conexión, se mantiene un borrador local y una cola de reintento. La pantalla muestra **Reintentar guardado** para reenviar los mismos datos y **Descartar** para eliminar el borrador. Tras un guardado exitoso, el borrador y el envío pendiente se eliminan.

El ERP se entrega como PWA instalable y conserva la aplicación, la sesión y las consultas de Supabase realizadas previamente. Para prepararlo, instálalo y ábrelo al menos una vez con conexión. Al perder conexión, puede abrirse desde el dispositivo; el acceso requiere una sesión que ya estuviera iniciada y solo estarán disponibles los datos consultados anteriormente, que podrían estar desactualizados.

Las escrituras realizadas contra Supabase —incluidos formularios, RPC, modificaciones de catálogo y operaciones de otros módulos— quedan interceptadas por una cola offline persistida en IndexedDB. Las operaciones capturadas con el navegador sin conexión se reenvían al recuperar conexión, usando la sesión vigente del mismo usuario. Las solicitudes que fallan con el navegador reportando conexión o reciben un error del servidor requieren reintento manual; un corte ambiguo podría haber sido procesado en el servidor, por lo que la interfaz advierte del riesgo de duplicar antes de reintentarlas.

Las cargas de PDF e imágenes utilizadas en comprobantes de proveedores y recibos por honorarios también se conservan localmente como datos binarios. La sincronización reenvía primero el archivo a Supabase Storage y después el registro asociado.

---

## 4. Documentos internos de venta y comprobantes de proveedor

Estos documentos **no se integran con SUNAT/OSE**. El ERP no emite boletas ni facturas electrónicas oficiales, no calcula ni desglosa IGV y conserva los importes que ya existen en el pedido o en el documento recibido. Los PDF generados por el sistema muestran:

> DOCUMENTO INTERNO - SIN VALIDEZ TRIBUTARIA

### Despliegue

1. Aplica `supabase/migrations/30_erp_documentos_ventas_compras.sql` después de las migraciones 01 a 29. Puedes ejecutarla desde el **SQL Editor** de Supabase o, si el proyecto está enlazado con Supabase CLI, desde la raíz:
   ```bash
   supabase link --project-ref <PROJECT_REF>
   supabase db push
   ```
2. La migración crea el bucket privado `erp-comprobantes-proveedor`, sus políticas de Storage, las tablas y los RPC. No crees el bucket manualmente ni publiques su contenido.
3. Despliega el frontend normalmente. No hacen falta Edge Functions ni secretos adicionales para estos flujos.

### Permiso Gerente de Acopio

Para habilitar el rol `gerente_acopio`, aplica `supabase/migrations/32_erp_gerente_acopio.sql` después de las migraciones 01 a 31. Este rol puede gestionar agricultores, recepciones y comprobantes de proveedor desde **Acopio**; no recibe acceso a las cotizaciones por fanega ni a los costos reservados a `gerente_general`. La migración debe ejecutarse en cada proyecto Supabase donde se quiera habilitar el rol.

### Flujo de documentos de venta

1. Un usuario con rol `gerente_comercial` o `gerente_general` abre **Comercialización** y selecciona un pedido existente que no esté anulado.
2. Desde el historial del pedido, elige **Generar comprobante interno**. El servidor asigna la serie y el correlativo, guarda una copia de los datos del cliente y las líneas del pedido, y conserva el total existente en soles.
3. Se puede revisar la vista previa y descargar el PDF. El título es **Comprobante interno de venta**; no es una boleta oficial.
4. Solo puede haber un `COMPROBANTE_INTERNO` emitido por pedido. Para volver a emitirlo, se debe anular el documento anterior indicando el motivo. El historial conserva el original como `ANULADO` y registra el documento de anulación; después se puede emitir otro comprobante interno.

### Historial y reimpresión de comprobantes de venta

Abre **Comprobantes de venta** desde el menú lateral o desde **Comercialización**. Puedes consultar los originales emitidos y anulados, buscar por folio, pedido, cliente o documento y filtrar por fecha de emisión y estado. **Reimprimir** abre el PDF del comprobante guardado con el mismo folio. Si el navegador bloquea la pestaña, usa **Descargar PDF**.

El historial usa los registros de la migración 30.

### Flujo de boletas y otros documentos recibidos en compras

En compras **no se genera una boleta propia del molino**. En **Acopio**, dentro de la ficha del lote, abre **Comprobantes de proveedor** y registra el documento que entregó el proveedor:

1. Selecciona un agricultor registrado o ingresa el nombre y documento del proveedor.
2. Elige el tipo recibido (`BOLETA`, `FACTURA`, nota de crédito/débito, guía u otro), completa serie, número, fecha e importe tal como aparecen en el documento.
3. Adjunta el archivo PDF, JPG o PNG (máximo 10 MB). Se guarda en Storage privado y se abre mediante una URL firmada temporal.
4. Si hay un error, anula el registro indicando un motivo y registra el documento correcto. El registro original se conserva.

El aviso de la pantalla aclara que se trata de documentos recibidos y no emitidos por el molino. El **Reporte de comprobantes de proveedor** permite filtrar por fechas, proveedor y tipo y exportar el listado a PDF; ese listado no sustituye ni vuelve a emitir los documentos del proveedor.

### Cómo probar

Usa cuentas de prueba propias de Supabase Auth con sus perfiles y roles asignados; no asumas que los usuarios de ejemplo del README existen en tu proyecto.

- **Ventas:** inicia sesión como `gerente_comercial` o `gerente_general`; usa un pedido no anulado con cliente, líneas y total mayor que cero. Genera el comprobante, comprueba serie/correlativo, datos y total en la vista previa y descarga el PDF. Intenta emitir otro comprobante interno para el mismo pedido: debe pedir que anules el anterior. Anúlalo con motivo y comprueba el historial y la posibilidad de reemitir.
- **Compras/acopio:** inicia sesión como `operario`, `gerente_acopio` o `gerente_general`; abre un lote y registra una boleta recibida con archivo adjunto. Comprueba que aparece en el historial y que **Ver archivo** abre una URL temporal. Intenta registrar el mismo proveedor, tipo, serie y número de nuevo: debe rechazarse como duplicado. Anula el primer registro con motivo y verifica que permanece en el historial.
- **Sin permiso:** usa un usuario sin los roles anteriores e intenta emitir/anular documentos de venta o registrar/anular comprobantes de proveedor. El servidor debe rechazar las operaciones; ocultar o mostrar botones en la interfaz no sustituye esta validación.
- **Validaciones:** prueba un documento de proveedor que no sea DNI de 8 dígitos ni RUC de 11, un importe cero, un adjunto mayor de 10 MB y una extensión o formato no permitido; deben rechazarse.
- **PDF:** confirma que los PDF muestran el logo, RUC `20600470583`, la razón social `DISTRIBUIDORA E IMPORTADORA CARAL S.A.C.` (nombre comercial Molino Caral) y la leyenda de documento interno. Revisa que el importe no tenga IGV añadido o desglosado.

La migración incluye ejemplos SQL con `SET LOCAL ROLE authenticated`, `request.jwt.claim.sub` y `ROLLBACK`. Para verificar el ciclo completo (subida a Storage, vista previa, anulación y reemisión), realiza además las pruebas desde la interfaz.

## Registro y gestión de maestros, paradas y cuotas

Aplica en orden `supabase/migrations/33_erp_gestion_catalogos.sql` y
`supabase/migrations/34_erp_paradas_y_cuotas.sql` sobre una base con las
migraciones 01 a 32. Luego despliega el frontend.

- En **Catálogos**, Gerencia General y Operaciones pueden gestionar variedades, productos, presentaciones, equipos y estibas. Comercial y Gerencia General pueden gestionar clientes. **Acopio → Gestionar agricultores** usa los permisos de la migración 32.
- En **Producción → Gestionar paradas**, Operarios y Operaciones registran una parada por equipo. Operaciones puede aprobar o rechazar las paradas pendientes.
- En **Comercialización**, usa **Programar cuotas** en un pedido vigente sin cuotas. El total se reparte en vencimientos mensuales desde la fecha indicada y se respeta el máximo de cuotas del cliente. Los importes se registran al céntimo y quedan disponibles en **Finanzas y Cobranza**.

## Proveedores y alertas de stock mínimo

Aplica `supabase/migrations/35_erp_proveedores_y_stock_minimo.sql` después de la migración 34.

- **Catálogos → Proveedores** permite registrar y editar los contactos de abastecimiento. Gerencia de Acopio también puede abrir este maestro desde **Acopio**.
- **Catálogos → Insumos** permite registrar envases y otros suministros con su unidad de medida. En **Inventario → Todas las existencias** se registran las entradas y salidas de quienes usan ese catálogo.
- En **Inventario → Todas las existencias → Configurar mínimo** se define un mínimo y, opcionalmente, un proveedor preferido por artículo. Los productos se pueden medir en kg o sacos, la cáscara por variedad en kg y los insumos en su propia unidad. Un mínimo vacío desactiva su alerta.
- El contador de **Inventario** y la lista **Alertas activas** identifican las existencias que están en el mínimo o por debajo, incluidos los artículos agotados. La existencia de productos procede de movimientos aprobados y la de cáscara de los saldos de Acopio.

## Registro de activos y gestión de mantenimientos

Aplica `supabase/migrations/36_incidentapp_mantenimientos.sql` después de la migración 35.

- **Activos → Registro de activos** reúne maquinaria, equipos TI y otros activos. Al cambiar su estado a **Mantenimiento** se abre la programación del trabajo. Si se cierra el formulario, queda disponible en la agenda para continuar la asignación.
- **Activos → Gestión de mantenimientos** permite programar o reprogramar, seleccionar un técnico de la sucursal, registrar el SLA en minutos y consultar duración prevista y real. Se sugieren técnicos disponibles por carga combinada de incidentes abiertos o en proceso y mantenimientos pendientes de ejecutar o en curso.
- El inicio y cierre por parte del técnico se integran en IncidentApp. El contrato para la aplicación Android está en `supabase/incidentapp/ANDROID_STUDIO_INTEGRATION.md`.

## Flujos operativos de planta

### Producción

Aplica `supabase/migrations/39_erp_trazabilidad_produccion_inventario.sql` para habilitar la lectura del detalle de salidas de cada lote según el rol.

1. En **Acopio → Nueva recepción**, el usuario autorizado registra la variedad, el agricultor, el lote y los kilogramos recibidos. Selecciona ese lote como materia prima al registrar producción.
2. En **Producción → Nuevo lote**, el Operario o Gerencia de Operaciones ingresa código, fecha, turno, tiempo, lote de cáscara y kilogramos consumidos. Registra la merma y su motivo cuando corresponda.
3. Usa **Añadir salida** para registrar el arroz pilado y los subproductos del mismo proceso. Cada salida lleva producto, presentación cuando corresponda, estiba, sacos y kilogramos. Antes de guardar, compara el total de salidas y la merma con el consumo informado.
4. Al guardar, se descuenta el consumo de la disponibilidad de la cáscara y las salidas quedan **Pendientes**. En el historial, **Ver salidas** muestra el detalle de producto, presentación, estiba, sacos y kilogramos. El botón también está disponible para cuentas de consulta.
5. Gerencia de Operaciones pulsa **Aprobar** o **Rechazar** en un lote pendiente. Aprobar incorpora las salidas al stock disponible. Rechazar devuelve el consumo al lote de cáscara y deja las salidas como rechazadas en el historial de movimientos.

### Inventario

- **Stock por ubicación** muestra una fila por producto, presentación, lote y estiba. **Disponible** es el saldo de movimientos aprobados. **Pendiente** muestra lo que espera aprobación. El saldo aprobado puede incluir kilogramos comprometidos en tickets, que el servidor considera al validar reducciones.
- Busca por código de lote o pulsa el lote en la tabla para enfocarlo en el historial. **Historial de movimientos** muestra los 200 movimientos más recientes y permite filtrarlos por estado. Incluye lote, estiba, presentación, cantidades y motivo cuando corresponde.
- Gerencia General y Gerencia de Operaciones pueden usar **Registrar ajuste** para un lote de producción. **Ajustar saldo** abre el formulario desde una fila y copia su producto, presentación, lote y estiba. Usa cantidades con signo e indica el motivo. El ajuste queda aprobado y se agrega al historial.
- La migración `39_erp_trazabilidad_produccion_inventario.sql` valida en el servidor las reducciones de kilogramos y sacos de la presentación seleccionada y protege las reservas del lote. La pantalla también muestra el saldo aprobado de la fila antes de guardar.
- La disponibilidad de la materia prima se consulta en **Acopio**. Las entradas y salidas de envases y demás insumos se registran en **Inventario → Alertas de stock mínimo → Todas las existencias → Registrar movimiento**, usando la unidad definida para cada insumo.

**Comprobación de ejemplo en una base de prueba.** Consume 70 kg de cáscara en un lote con salidas de 50 kg de arroz pilado y 20 kg de subproducto. Antes de aprobarlo, las salidas deben mostrar 50 y 20 kg pendientes. Tras la aprobación deben sumarse 50 y 20 kg al disponible. En otro lote de prueba, rechaza la producción y confirma el retorno de su consumo a la disponibilidad de cáscara. Para probar los ajustes, selecciona una fila y comprueba que una reducción superior al saldo de su presentación sea rechazada.

### Subproductos y Despachos

1. **Subproductos producidos** muestra las salidas cuya categoría es **Subproducto** cuando su lote de producción está **Aprobado**. Una salida puede aparecer aquí sin estar disponible para ticket: para emitirlo debe quedar stock aprobado positivo del mismo producto, lote de origen y estiba. Si faltan filas, verifica la categoría y el estado del lote; si no aparece como opción al emitir, revisa **Inventario** por producto, lote y estiba.
2. Solo el **Operario** emite tickets con **Nuevo ticket**. Selecciona producto y estiba y distribuye los kg entre los lotes de origen con saldo positivo. El ticket queda pendiente de pago. La RPC vuelve a comprobar el stock y las reservas de otros tickets al guardar; si el saldo libre cambió, rechaza la operación. Las reservas se mantienen hasta validar la salida.
3. **Gerencia de Finanzas** abre **Finanzas y Cobranza → Tickets de subproducto pendientes de cobro** y registra el cobro con un número de recibo. La acción también permanece disponible en el historial de **Subproductos y Despachos**. Cobrar cambia el estado del ticket, pero no descuenta todavía el inventario.
4. En garita, un **Operario distinto de quien cobró** usa **Validar salida**. La operación registra un movimiento de despacho por cada asignación de lote, descuenta esos kg del stock aprobado y conserva el ticket en el historial. No se puede validar un ticket pendiente de pago ni validar dos veces la misma salida.
5. La migración `37_erp_consulta_despachos_operaciones.sql` habilita la consulta de tickets y lotes de origen para Gerencia de Operaciones. Los importes y recibos siguen restringidos a Finanzas y Gerencia General.

**Prueba de aceptación en una base de pruebas.** Con un Operario, registra un lote con una salida de subproducto y confirma que no está disponible para ticket mientras el lote esté pendiente. Aprueba el lote con Gerencia de Operaciones y verifica que la salida aparece y que el stock aprobado es positivo en su estiba. Como Operario, usa **Nuevo ticket**, asigna una parte del saldo a su lote de origen y confirma que queda pendiente de pago; intenta reservar más kg que el saldo libre y confirma que la base lo rechaza. Cobra el primer ticket desde Finanzas con un recibo. Valídalo en garita con otro Operario y confirma que se genera el despacho con los kg asignados, baja el stock por esa cantidad y el ticket queda como pagado y con salida validada. Comprueba también que el cajero no puede validar su propio ticket.

### Verificar maquinaria y QR

En **Activos → Registro de activos → Verificar equipos de planta**, selecciona la sede. El cruce muestra candidatos por código o nombre y sus QR y series, cuando existen. Verifica físicamente la serie antes de registrar. **Registrar maquinaria** abre el formulario con sede, nombre y tipo **Maquinaria** ya seleccionados. El QR se genera al guardar.

### Notificaciones

La campana y el historial de **Notificaciones** están disponibles para todos los roles ERP activos. Ambos muestran las mismas fuentes: los avisos ERP visibles según el rol y las notificaciones de IncidentApp dirigidas a la cuenta autenticada. La campana muestra los 10 avisos más recientes y su contador incluye todas las notificaciones visibles sin leer. Marcar una notificación como leída en cualquiera de las dos vistas sincroniza el estado en la otra.

## Fase 2 · Importar clientes y agricultores por CSV (IF-08)

Aplica `supabase/migrations/38_erp_importar_catalogos_csv.sql` para habilitar la importación. Los roles de Gerencia General y Finanzas pueden entrar en **Catálogos → Importar CSV**.

1. Selecciona el catálogo de destino y descarga su plantilla. Clientes requiere `documento,nombre,destino` y Agricultores requiere `documento,nombre,zona`. Los teléfonos son opcionales. En clientes, el límite de crédito y número máximo de cuotas toman 0 y 1 si se dejan vacíos.
2. Carga un CSV de hasta 1.000 filas y 1 MB, separado por comas o punto y coma. Conserva los documentos como texto en Excel.
3. Revisa la vista previa y corrige los errores señalados por línea antes de importar. Los DNI tienen 8 dígitos y los RUC, 11.
4. Al confirmar, se registran los documentos nuevos en una sola transacción. Los documentos ya existentes se omiten y se contabilizan en el resultado. Los registros existentes conservan sus datos.

## Planillas: régimen de pequeña empresa, ficha, conceptos, honorarios y cierre (migraciones 41 a 46)

Aplica en orden, después de la migración 40, desde el **SQL Editor** de Supabase:

| Migración | Qué agrega |
| --- | --- |
| `41_planillas_regimen_pequena_empresa.sql` | Datos legales de la empresa (DISTRIBUIDORA E IMPORTADORA CARAL S.A.C.), régimen por defecto **pequeña empresa (REMYPE)** y cálculo de CTS, gratificación y vacaciones según el régimen. |
| `42_planillas_ficha_trabajador.sql` | Ficha del trabajador: fecha de ingreso, CUSPP, cuentas de sueldo y CTS, EsSalud/EPS, Vida Ley, SCTR y tasas de los seguros. |
| `43_planillas_conceptos_quinta.sql` | Ingresos y descuentos del mes (feriado/descanso trabajado, nocturno, subsidios, adelantos), préstamos en cuotas, retención judicial, **quinta categoría automática** y RMV/UIT en los parámetros del mes. |
| `44_planillas_beneficios_vacaciones_cese.sql` | Pago de gratificación y depósito de CTS, control de vacaciones y **liquidación de beneficios sociales por cese**. |
| `45_honorarios_cuarta_categoria.sql` | Prestadores por recibo por honorarios, retención del 8 % (recibos mayores a S/ 1,500, salvo suspensión), pagos y **paso a planilla**. |
| `46_planillas_cierre_y_entrega.sql` | Cierre de la planilla (borrador → cerrada → pagada), bloqueo de cambios en meses cerrados y constancia de entrega de boletas. |

### Reglas por régimen laboral

| Concepto | Pequeña empresa (REMYPE) | Régimen general | Microempresa (REMYPE) |
| --- | --- | --- | --- |
| Vacaciones | 15 días | 30 días | 15 días |
| CTS | 15 remuneraciones diarias por año (tope 90) | Completa | No corresponde |
| Gratificación | Media remuneración (julio y diciembre) + 9 % | Una remuneración + 9 % | No corresponde |
| Salud | EsSalud 9 % | EsSalud 9 % | EsSalud o SIS |
| Indemnización por despido arbitrario | 20 rem. diarias por año (tope 120) | 1.5 rem. por año (tope 12) | 10 rem. diarias por año (tope 90) |

Parámetros vigentes usados por defecto: RMV S/ 1,230 desde el 01/10/2026 (D.S. 015-2026-TR) y UIT 2026 S/ 5,500.

### Pestañas del módulo Planillas

1. **Personal y contratos**: el régimen por defecto es pequeña empresa.
2. **Ficha del trabajador**: completa DNI, CUSPP, cuentas, salud y seguros; registra las tasas de Vida Ley y SCTR.
3. **Ingresos y descuentos**: conceptos del mes, préstamos, retención judicial y resumen con la quinta categoría.
4. **Generar planilla**: configura los parámetros del mes (incluye RMV y UIT) y usa el botón **Usar conceptos del mes**.
5. **Descuentos y aportes**: imprime la **boleta de pago** completa y registra su entrega.
6. **Beneficios sociales**: calcula y registra el pago de la gratificación o el depósito de la CTS.
7. **Vacaciones y cese**: control de periodos vacacionales y liquidación por cese con PDF.
8. **Honorarios (4.ª cat.)**: prestadores, recibos, retenciones, reporte mensual y paso a planilla.
9. **Cierre y reportes**: resumen del mes, provisiones, indicadores, cierre, pago y archivos referenciales para PLAME y AFPnet.

Los archivos de PLAME y AFPnet son referenciales; valida su estructura con el PDT PLAME y AFPnet antes de usarlos.

## Operaciones, calidad, finanzas y gobierno de TI (migraciones 47 a 50)

Aplica en orden, después de la migración 46, desde el **SQL Editor** de Supabase:

| Migración | Qué agrega | Proceso COBIT |
| --- | --- | --- |
| `47_operaciones_mantenimiento_produccion.sql` | Plan de mantenimiento preventivo por máquina (frecuencia y responsable), registro de ejecución a tiempo o tarde, repuestos críticos con descuento automático del inventario, plan mensual de producción frente a la capacidad, horas de parada y cuellos de botella. | BAI04 |
| `48_calidad_trazabilidad.sql` | Análisis de laboratorio por lote (humedad, quebrado, blancura, impurezas, cocción) evaluado en el servidor contra la calibración; **un lote no conforme no puede pasar a orden de despacho**; trazabilidad agricultor → acopio → lote → calidad → pedido → despacho. | BAI04 / APO14 |
| `49_compras_cobranza_costos.sql` | Órdenes de compra, recepción con ingreso al inventario, cuentas por pagar y pagos a proveedores; antigüedad de la cartera (por vencer, 1-30, 31-60, 61-90, más de 90 días); gastos operativos y costo y margen por lote. | EDM02 |
| `50_gobierno_ti_cobit.sql` | Cartera de inversiones de TI con caso de negocio, actas de la reunión mensual con acuerdos, respaldos y pruebas de restauración, inventario de datos críticos, detección de duplicados e incompletos, indicadores manuales, niveles de capacidad y **tablero COBIT** con semáforo y regla de escalamiento. | EDM02, APO14, BAI04, BAI02 |

### Dónde se ve cada cambio

Los módulos usan la misma barra de submenú que Planillas (grupos con menús desplegables y menú plegable en el celular) y abren ventanas emergentes para registrar o confirmar.

- **Producción** → *Producción*: Lotes de producción · Plan y capacidad. *Calidad*: Control de calidad · Trazabilidad (ficha en PDF). *Mantenimiento*: Mantenimiento preventivo (calendario) · Repuestos críticos · Paradas de máquina. *Costos*: Costos por lote.
- **Inventario** → Existencias y ajustes · Stock mínimo e insumos · Repuestos críticos.
- **Acopio** → Lotes de cáscara · Comprobantes de proveedor · Trazabilidad.
- **Finanzas y Cobranza** → *Cobranza*: Cartera y cobros · Antigüedad y estados de cuenta. *Compras*: Órdenes de compra · Cuentas por pagar. *Rentabilidad*: Costos por lote (con los gastos del mes).
- **Gobierno de TI (COBIT)** (menú nuevo) → Tablero COBIT · Actas de reunión · Inversiones de TI · Respaldos · Calidad de datos.
- **Reportes** → sus tres secciones también usan la barra de submenú.

### Indicadores del tablero

| Proceso | Indicador | Meta |
| --- | --- | --- |
| BAI04 | Horas de parada del mes | 30 % menos que la línea base |
| BAI04 | Mantenimientos preventivos a tiempo | ≥ 90 % |
| BAI04 | Cumplimiento del plan de producción | ≥ 95 % |
| APO14 | Registros maestros completos | ≥ 95 % |
| APO14 | Grupos de posibles duplicados | 0 |
| APO14 | Prueba de restauración verificada en el trimestre | 100 % |
| EDM02 | Inversiones con caso de negocio | 100 % |
| EDM02 | Reducción de horas de trabajo manual | ≥ 30 % |
| BAI02 | Requisitos del negocio cubiertos | ≥ 90 % |

Semáforo: verde si cumple la meta, ámbar si se desvía hasta 10 %, rojo si se desvía más. Un indicador se **escala** a la gerencia general cuando se desvía más de 10 % dos meses seguidos. Las líneas base, las horas manuales y los requisitos se registran con el botón **Datos del mes** del tablero.

El texto para los informes del curso está en `docs/PROPUESTA_MEJORAS_COBIT.md`. El módulo de seguridad y salud en el trabajo se gestiona en IncidentApp y la conexión con SUNAT queda fuera del alcance.

