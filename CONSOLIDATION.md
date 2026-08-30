# Consolidación segura de MWPANEL-4.0

Este repositorio reúne las dos aplicaciones que comparten identidad y base de
datos:

- La raíz contiene **Secretaría**, cuyo origen operativo es
  `/opt/mw-secretaria`.
- `MWPANEL/` contiene **MW Panel**, cuyo único origen operativo es
  `/opt/mw-panel`.

`/opt/mw-secretaria/MWPANEL` es una copia histórica y no debe utilizarse para
desarrollar, desplegar ni consolidar cambios.

## Qué forma parte del repositorio

- Código fuente de backend y frontend, pruebas y fixtures sintéticos.
- Migraciones, seeds curriculares y contrato compartido de base de datos.
- Configuración reproducible de TypeScript, Nest, Vite, Jest/Vitest, Docker,
  nginx, despliegue y monitorización.
- Plantillas de entorno (`*.example`) sin valores operativos.
- Documentación técnica vigente, incluida la API de Hermes.

La producción actual usa Nginx en el host y contenedores que todavía no están
administrados de forma completa por Compose. El procedimiento vigente y su
rollback están en `MWPANEL/DEPLOY.md`; normalizar la orquestación será una
migración de infraestructura separada.

## Qué nunca forma parte del repositorio

- `.env`, claves privadas, credenciales de servicio, cookies, JWT o capturas de
  autenticación.
- Backups, dumps SQL, bases de datos, uploads o documentos con datos personales.
- `node_modules`, `dist`, bundles de frontend, informes de pruebas y logs.
- Copias históricas o duplicadas del proyecto y scripts de diagnóstico ad hoc.

Los `.gitignore` de la raíz y de `MWPANEL/` aplican estas reglas, pero no
reemplazan la revisión previa: antes de publicar se construye un árbol limpio
por lista permitida y se escanea su contenido.

## Comprobaciones antes de publicar

1. Instalar dependencias con los lockfiles versionados.
2. Compilar ambos backends y ambos frontends.
3. Ejecutar las pruebas dirigidas y `scripts/contract-check.sh` después de las
   migraciones.
4. Verificar que no hay ficheros grandes o rutas sensibles versionadas.
5. Ejecutar un detector de secretos sobre el árbol que se va a confirmar.

Una alerta en la historia anterior no se soluciona únicamente borrando el
fichero actual: la credencial afectada debe revocarse o rotarse y, si se decide
reescribir la historia, hacerlo como una operación separada y coordinada con
todos los clones del repositorio.
