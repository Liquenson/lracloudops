# LRA CloudOps — Production Readiness Audit

**Actualizado:** 2026-12-05  
**Rama observada al cierre:** `feat/production-readiness-remediation`  
**Rama indicada por el usuario:** `fix/dependency-security-audit` (ambas referencias apuntan a `a67c6b2`)  
**HEAD revisado:** `a67c6b2` (no se creó ningún commit)  
El reflog registró un checkout a la rama `feat/production-readiness-remediation` durante esta sesión, sin comando de Git de checkout emitido por mí. Intenté volver a la rama indicada; el sandbox rechazó la escritura de `.git/index.lock` (`Permission denied`). Las referencias siguen en el mismo commit y todos los cambios permanecen en el árbol de trabajo.  
**Veredicto:** **NO APTO para declarar producción preparada.** Los bloqueos de código corregibles se atendieron, pero faltan configuración y comprobaciones externas.

## 1. Resumen ejecutivo

Se eliminaron los Payment Links ficticios de las páginas activas. Ahora se aceptan solamente URLs HTTPS válidas de `buy.stripe.com` configuradas para el build; si falta un link, la página ofrece contacto y no simula un checkout. El Worker público de análisis ahora aplica un rate limit de Cloudflare, requiere Turnstile verificado en servidor, valida hostname y acción, limita el cuerpo a 8 KiB, falla cerrado cuando falta configuración o falla Siteverify, y registra eventos sin datos personales ni secretos.

La suite completa acabó limpiamente con **72 pruebas pasadas y exit code 0**. El proceso de Lighthouse sigue sin poder conectar al puerto CDP local en este sandbox Windows; se usó explícitamente el Chromium instalado por Playwright y se mantuvo el destino filesystem, pero no se obtuvo una medición. `npm audit` y GitHub API quedaron bloqueados por la restricción de red. No se verificó ni desplegó la configuración en Cloudflare, ni se iniciaron flujos reales de Stripe, correo o escaneo.

## 2. Arquitectura y flujo

- Astro 7 genera un sitio estático EN/ES en `dist/`; Cloudflare Pages sirve el resultado.
- Las páginas de servicios/precios leen Payment Links desde variables públicas de build. Los links de checkout son URLs públicas, no claves API.
- Formularios de contacto y auditoría envían el mensaje a Web3Forms. Si se proporciona un repo, el navegador también envía un POST JSON al Worker `lracloudops-webhook`; Turnstile protege el dispatch hacia el workflow `smart-scan.yml`.
- El widget de chat llama a un Worker remoto. Estadísticas de repositorios se consultan desde GitHub API durante build.

## 3. Stripe

### Cambios

- Se reemplazaron los marcadores de retainer/auditoría por `PUBLIC_STRIPE_RETAINER_PAYMENT_LINK` y `PUBLIC_STRIPE_AUDIT_PAYMENT_LINK`.
- `src/lib/payment-links.ts` valida esquema HTTPS, host exacto `buy.stripe.com`, path no vacío y segmentos marcador.
- EN/ES ocultan botones de pago cuando el valor falta o no es válido y muestran una acción de contacto; el servicio de auditoría conserva el enlace a la auditoría gratuita.
- Se actualizaron `docs/stripe-setup.md` y pruebas para el fallback sin configuración.

### Estado y dato pendiente

No hay URLs reales proporcionadas en el repositorio. El propietario debe crear o confirmar, en modo test primero:

1. Link de **Infrastructure Security Audit**: €249 pago único, según el precio actual de la web.
2. Link de **Platform Retainer**: €699 mensual, según el precio actual de la web.
3. Moneda, impuestos, intervalo recurrente y retorno a `/payment-success`.

Configurar esas URLs como variables `PUBLIC_STRIPE_*_PAYMENT_LINK` de Cloudflare Pages. Estas variables se publican en el HTML generado y nunca deben contener una clave secreta. No se inició ningún checkout.

**Estado:** integración por código implementada y fallback probado localmente; sin Payment Links, modo test ni producción verificados. El flujo de pago no está activo en las páginas mientras no se configuren los valores.

## 4. Webhook y seguridad

### Controles implementados

- Métodos: `OPTIONS` para preflight, `POST` para JSON, y `405` para otros métodos. CORS acepta el origen canónico `https://lracloudops.com`.
- Rate limit nativo de Workers por `CF-Connecting-IP`: cinco POST por minuto, binding configurado en `workers/webhook/wrangler.toml`. Si falla el binding, el Worker devuelve `503`; al alcanzar el límite devuelve `429` y `Retry-After: 60`.
- Body limitado en streaming a 8 KiB, incluso si `Content-Length` falta o es incorrecto. Se validan JSON, campos permitidos, tipos, email y formato de repo.
- Para escaneos, token Turnstile requerido y validado en Siteverify; se comprueban `success`, hostname esperado y action `smart_scan`. La verificación de Cloudflare rechaza tokens expirados/reutilizados; hay prueba local de rechazo de replay.
- Si faltan el secreto de Turnstile o el hostname, si el token no valida o Siteverify no responde, no se despacha el workflow. Sin token válido responde `403`; con el servicio de verificación caído responde `503`.
- GitHub se invoca solo después de los controles. Fallos de GitHub devuelven `502` sin exponer detalles al cliente.
- Logs estructurados registran eventos y códigos de estado, nunca nombre, email, repo, token ni credenciales. Alertas de Resend tienen timeout y escapan HTML.
- Se añadió Turnstile condicional a formularios EN/ES. Sin `PUBLIC_TURNSTILE_SITE_KEY`, las páginas explican que el escaneo automático no está configurado; los mensajes normales de contacto siguen disponibles.
- Se añadió `challenges.cloudflare.com` a `connect-src` de CSP.

### Límites pendientes

- El binding y Turnstile solo están configurados en el código local. No se desplegó el Worker ni se confirmó el secreto Turnstile/GitHub en Cloudflare.
- Cloudflare documenta el rate limit de Workers como aproximado y por ubicación, no como una cuota global estricta. Para control global/costes, añadir una regla WAF/rate limit en la zona además del binding. [Documentación de Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- `Origin` es una regla CORS, no autenticación; la protección para el dispatch viene del token verificado y el rate limit.
- La widget key `PUBLIC_TURNSTILE_SITE_KEY` debe configurarse en el build Pages; el secreto `TURNSTILE_SECRET_KEY` debe almacenarse con `wrangler secret put`. No se incluyeron valores ficticios.
- El Worker no se invocó contra producción para evitar dispatches, gasto de Actions/AI o correos.

## 5. Playwright y accesibilidad

### Causa y arreglo del cierre

Playwright ejecutaba el preview como proceso gestionado. En este sandbox Windows, el cierre del árbol de procesos falla con `taskkill: Acceso denegado` y el runner queda esperando al hijo, aunque los casos ya hayan terminado. La configuración ahora ejecuta Astro directamente con Node, usa un único worker y reutiliza un preview local ya iniciado; en CI, donde no existe servidor compartido, Playwright inicia y limpia su propio proceso. Para pruebas locales en el sandbox se inició el preview por separado y se detuvo al acabar.

### Correcciones y evidencia

- Se cerró el contexto manual del test de idioma en `finally`.
- Las comprobaciones axe usan `prefers-reduced-motion: reduce` para no medir colores durante una transición.
- Axe encontró además controles de carrusel de solo 6×6 px. Se mantuvo el punto visual de 6 px y se amplió el botón accesible a 24×24 px.
- `npm test -- --reporter=dot`: **72 passed (1.1 min), exit 0**. Incluye controles Worker, fallback Stripe, navegación, redirect ES y axe en 38 rutas ES/EN.

## 6. Lighthouse y rendimiento

- Se fijó la ruta de Chrome a `chromium.executablePath()` en el workflow semanal y el upload por defecto de LHCI ahora es `filesystem`; no se usa almacenamiento público temporal.
- El workflow semanal también escribe a filesystem. Se mantuvieron los cuatro URLs de medición.
- Ejecución local explícita con Chromium de Playwright, `--config=lighthouserc.json`, servidor local existente y upload filesystem: Chrome arrancó, pero LHCI no pudo obtener el WebSocket CDP en `127.0.0.1:<puerto>` (`Failed to fetch browser webSocket URL`). No hay scores ni informes válidos nuevos.
- Causa residual: el sandbox permite Chrome por el transporte pipe de Playwright, pero bloquea/falla el puerto CDP que usa Lighthouse. Repetir en Linux CI o en un host local sin esa restricción.
- El repo contiene además un `.lighthouserc.json` local ignorado por Git; lo inspeccioné y preservé. El script `npm run lhci` fuerza filesystem para que esa configuración local no pueda seleccionar upload temporal público.

**Resultado:** objetivo Lighthouse ≥90 y métricas LCP/FCP/TBT/CLS siguen sin verificar. No se reutilizan puntuaciones anteriores como actuales.

## 7. npm audit y dependencias

- Registry configurado: `https://registry.npmjs.org/`; no se detectó proxy u opción offline activa.
- `npm ping` no completó dentro del entorno. `npm audit --audit-level=moderate` volvió a fallar en el endpoint `/npm/v1/security/advisories/bulk`; npm tampoco pudo escribir su log bajo el directorio de caché protegido.
- No se actualizaron dependencias: no hubo advisories nuevos verificables ni base de datos remota accesible. `npm ls --depth=0` había pasado en la revisión anterior; ejecutar auditoría desde CI/red con acceso antes de release.

## 8. Integraciones

| Integración | Implementación | Prueba local | Entorno test / producción |
|---|---|---|---|
| Cloudflare Pages | Build estático y headers configurados | Build local: 39 páginas | No verificado; sin deploy |
| Worker de formulario/scan | Rate limit, Turnstile, validación y dispatch | 11 pruebas de handler con dependencias simuladas; dry-run Wrangler compiló el binding `5 requests/60s` | No desplegado; secretos/Turnstile pendientes de confirmar |
| Stripe | URLs leídas y validadas desde build vars; contacto si faltan | Validación/fallback probado con Playwright | Sin URLs reales/test; no verificado en producción |
| GitHub API | Cliente de datos en build y dispatch workflow | El build ejecutó fallbacks | API bloqueada por `EACCES`; dispatch real no probado |
| ChatWidget | Widget y URL Worker implementados | Estado abrir/cerrar y teclado probado | Respuesta remota no verificada |
| Web3Forms | Formularios EN/ES cableados | Presencia/rutas probadas | No se envió formulario real |
| Google Analytics | GA4 presente con ID configurable | HTML/build local | No se midió evento real ni consentimiento en producción |

## 9. CI/CD y observabilidad

- El workflow de Lighthouse se actualizó para seleccionar el Chromium de Playwright y guardar resultados en filesystem. Los workflows no se ejecutaron contra GitHub.
- No se ejecutó push, merge ni deploy. Reglas de branch protection, secretos de Actions/Workers y rollback no se pueden verificar desde el checkout.
- `wrangler.jsonc` ya activa observabilidad. El Worker ahora registra eventos estructurados y seguros, pero las métricas, alertas y logs remotos siguen sin verificarse.

## 10. SEO e internacionalización

El build genera 39 páginas; sitemap y `robots.txt` están presentes. Las páginas EN/ES siguen cubiertas por el suite de rutas; axe pasó en las 38 rutas de accesibilidad y la ruta 404 se verifica por Playwright.

## 11. Archivos modificados

- Stripe: `src/lib/payment-links.ts`, `src/pages/pricing.astro`, `src/pages/es/precios.astro`, `src/pages/services.astro`, `src/pages/es/servicios.astro`, `docs/stripe-setup.md`.
- Worker/forms: `workers/webhook/index.ts`, `workers/webhook/wrangler.toml`, `public/js/audit-form.js`, `public/js/contact-form.js`, `src/pages/audit.astro`, `src/pages/es/auditoria.astro`, `src/pages/contact.astro`, `src/pages/es/contacto.astro`, `public/_headers`, `docs/webhook-setup.md`.
- QA/performance: `playwright.config.ts`, `tests/basic.spec.ts`, `tests/webhook.spec.ts`, `lighthouserc.json`, `package.json`, `.github/workflows/lighthouse-weekly.yml`.
- Informe: `docs/audits/PRODUCTION_READINESS_AUDIT.md`.
- Se preservaron los cambios preexistentes en `src/layouts/Layout.astro`, `docs/audits/AUDIT_SECURITY_REMEDIATION_2026-12-05.md` y `tests/basic.spec.ts`.

## 12. Validación final

| Verificación | Resultado |
|---|---|
| `npm run lint` | Pasó |
| `npx astro check` | Pasó: 76 archivos, 0 errores, 0 warnings, 0 hints |
| `npx tsc --noEmit -p workers/webhook/tsconfig.json` | Pasó |
| `npm run build` | Pasó: 39 páginas; GitHub API bloqueada y fallbacks usados |
| `npm test -- --reporter=dot` | Pasó: 72/72, exit 0 |
| Worker Wrangler `deploy --dry-run` | Pasó el bundle y mostró el binding de rate limit; no desplegó. Wrangler avisó que su log local no se podía escribir por permiso del sandbox |
| `npm audit --audit-level=moderate` | Bloqueado por endpoint del registry inaccesible |
| Lighthouse CI filesystem | Bloqueado por WebSocket CDP local; sin reporte/scores |
| YAML workflows | Pasó: los nueve workflows parsearon, incluido el workflow Lighthouse actualizado |
| `git diff --check` | Pasó tras la edición final del informe |

## 13. Bloqueos, riesgos y tareas externas

1. **Stripe:** el propietario debe proporcionar las URLs reales test y confirmar precio/intervalo; después configurar las URLs de producción en Cloudflare Pages. Hasta entonces, no existe checkout operativo.
2. **Turnstile:** crear widget y configurar `PUBLIC_TURNSTILE_SITE_KEY` en Pages y `TURNSTILE_SECRET_KEY` en Worker. El endpoint de scan debe permanecer fail-closed hasta entonces.
3. **Publicación:** desplegar Pages y Worker mediante el proceso aprobado y verificar headers, rate binding, secretos, logs y CORS desde producción. No se desplegó esta revisión.
4. **Dependencias:** repetir `npm audit` desde CI/red con registry accesible.
5. **Lighthouse:** repetir en CI Linux, guardar artifact local del job y establecer baseline de 3 corridas; el score 90 sigue abierto.
6. **Pruebas E2E externas:** ejecutar pago Stripe de prueba, formulario/Web3Forms de prueba, chat Worker, GitHub workflow en staging y eventos Analytics.
7. **Rate limit global:** considerar regla WAF adicional si se requiere cuota global estricta o protección de coste.
8. Confirmar branch protection, secretos CI y mecanismo real de rollback.

## 14. Operaciones que requieren intervención humana

No se hicieron pagos, cambios de credenciales, despliegues, cambios DNS, push, commit, merge ni operaciones cloud destructivas. El propietario debe proporcionar Payment Links reales y configurar las claves Turnstile/Worker en sus respectivos paneles; una persona autorizada debe aprobar y ejecutar los despliegues y validaciones externas.

## 15. Veredicto final

**No declarar listo para producción todavía.** Los marcadores de pago activos fueron eliminados y el código del Worker ahora contiene controles verificables. El servicio de pago sigue sin enlaces reales, el escaneo permanece cerrado hasta configurar Turnstile y desplegar el Worker, y las verificaciones de dependencias, Lighthouse y servicios externos siguen sin evidencia concluyente.


