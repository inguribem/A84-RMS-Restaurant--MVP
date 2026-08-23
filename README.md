# Cocina Digital

Repositorio del sistema de restaurante.

```
cocina-digital/
├── supabase/       # modelo de datos: migraciones, RLS, auditoría, eventos
├── scripts/        # siembra y verificación contra el Supabase local
├── apps/
│   ├── menu/       # menú digital público (Astro, SSR) -- ver apps/menu/README.md
│   └── api/        # backend/agente (FastAPI) -- ver apps/api/README.md
└── (pendiente)     # panel de administración (React + Vite)
```

Esta guía cubre el modelo de datos (pasos 1-7). Para el menú digital y la
API, una vez que el modelo de datos esté corriendo, ve a
`apps/menu/README.md` y `apps/api/README.md` respectivamente.

## Prerrequisitos

- **Docker Desktop** instalado y **corriendo** (el CLI de Supabase lo usa para levantar Postgres + Auth + Storage + Studio en contenedores).
- **Node.js** 18+ (para instalar el CLI de Supabase vía npm).
- **Python** 3.10+ (para el script de siembra de datos de prueba).
- Una cuenta de **GitHub** y, opcionalmente, el `gh` CLI instalado.

## 1. Crear el repositorio

```bash
mkdir cocina-digital && cd cocina-digital
git init
```

Copia dentro de esta carpeta todo lo que viene en este zip (`supabase/`,
`scripts/`, `requirements.txt`, `.gitignore`, este `README.md`).

Crea el repo en GitHub y conéctalo (con `gh` CLI):

```bash
gh repo create cocina-digital --private --source=. --remote=origin
```

O manualmente: crea el repo vacío en github.com y luego:

```bash
git remote add origin https://github.com/<tu-usuario>/cocina-digital.git
```

## 2. Instalar el CLI de Supabase

```bash
npm install -g supabase
supabase --version
```

(También se puede instalar con Homebrew en Mac: `brew install supabase/tap/supabase`.)

## 3. Inicializar Supabase en el repo

Como las migraciones ya vienen listas en `supabase/migrations/`, solo falta
que Supabase genere su archivo de configuración:

```bash
supabase init
```

Esto crea `supabase/config.toml` (no lo commitees con secretos reales) y
respeta la carpeta `supabase/migrations/` que ya existe con nuestros 9
archivos.

> **Importante:** el proyecto original (prototipado en un sandbox sin Docker)
> tenía un archivo extra `0002_auth_shim.sql` que simulaba a mano el esquema
> `auth` de Supabase. **Ese archivo NO está en este repo** — aquí usamos el
> `auth` real que trae el stack local de Supabase, así que no hace falta
> simularlo.

## 4. Levantar el stack local (Docker Desktop)

Con Docker Desktop abierto y corriendo:

```bash
supabase start
```

La primera vez descarga las imágenes (tarda unos minutos). Al terminar
imprime algo así — **guarda esta salida, la vas a necesitar**:

```
API URL: http://localhost:54321
DB URL: postgresql://postgres:postgres@localhost:54322/postgres
Studio URL: http://localhost:54323
anon key: eyJ...
service_role key: eyJ...
```

Las 9 migraciones se aplican automáticamente al levantar el stack. Puedes
confirmarlo abriendo **Studio** (`http://localhost:54323`) y viendo las
tablas en el editor, o corriendo:

```bash
psql "postgresql://postgres:postgres@localhost:54322/postgres" -c "\dt"
```

## 5. Sembrar datos de prueba (dos restaurantes, para poder probar aislamiento)

```bash
pip install -r requirements.txt
export SUPABASE_SERVICE_ROLE_KEY='<la service_role key que imprimió supabase start>'
python scripts/seed_local.py
```

Este script crea los usuarios de prueba vía la Admin API de Supabase (así no
hay que pelearse con las columnas internas de `auth.users`) y luego siembra
los restaurantes, menús, clientes, etc. Imprime los uuids que generó — los
vas a necesitar para el siguiente paso.

## 6. Verificar que el aislamiento y la auditoría funcionan

Abre `scripts/verify_local.sql`, reemplaza los `<uuid del ...>` por los que
imprimió el script de siembra, y corre:

```bash
psql "postgresql://postgres:postgres@localhost:54322/postgres" -f scripts/verify_local.sql
```

Deberías ver: 3 platillos para el mesero de La Fonda, "Cochinita pibil"
ausente para un usuario anónimo, 2 restaurantes para el súper admin, y que
`created_at`/`created_by` no cambian tras un `update` mientras que
`modified_at` sí.

## 7. Commit y push

```bash
git add .
git commit -m "Modelo de datos inicial: migraciones, RLS y auditoría"
git push -u origin main
```

## Comandos útiles del día a día

| Comando | Qué hace |
|---|---|
| `supabase start` / `supabase stop` | Prender/apagar los contenedores de Docker |
| `supabase db reset` | Borra la base local y vuelve a aplicar todas las migraciones desde cero (no re-siembra automáticamente — vuelve a correr `seed_local.py` después) |
| `supabase migration new <nombre>` | Crea un archivo de migración nuevo con el timestamp correcto |
| `supabase status` | Vuelve a imprimir las URLs y keys si las perdiste |

## Siguiente paso

Con el modelo de datos corriendo en Docker y en GitHub, sigue:

1. **Menú digital** (`apps/menu/`) — Astro con SSR, lee de Supabase con la
   anon key, RLS decide qué es público. Ver `apps/menu/README.md`.
2. **API/agente** (`apps/api/`) — FastAPI con las dos rutas de acceso a
   datos (simple con `supabase-py`, pesada con `app_agent` + SQLAlchemy).
   Ver `apps/api/README.md`.
3. **Panel de administración** (React + Vite) — pendiente, siguiente fase.
