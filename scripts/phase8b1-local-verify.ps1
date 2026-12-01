# Compatibility wrapper: keep the public script path stable while delegating
# to the corrected implementation beside it.
& (Join-Path -Path $PSScriptRoot -ChildPath 'phase8b1-local-verify-2.5.ps1') @args
exit $LASTEXITCODE

<#
Phase 8B.1 disposable local verification.
Run from a normal Windows PowerShell terminal with Docker Desktop access.
This script creates a uniquely named temporary Supabase project directory,
never links a remote project, and never prints credentials.
#>
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$work = Join-Path $env:TEMP "crystal-pos-phase8b1-$stamp"
New-Item -ItemType Directory -Path $work -Force | Out-Null
$report = Join-Path $work 'verification-report.txt'
function Log([string]$s) { $s | Tee-Object -FilePath $report -Append }
function Run([string]$file, [string[]]$args) { & $file @args 2>&1 | Tee-Object -FilePath $report -Append; if ($LASTEXITCODE -ne 0) { throw "$file failed with exit code $LASTEXITCODE" } }

Log "Phase 8B.1 local verification: $stamp"
Run 'docker' @('--context','desktop-linux','version','--format','{{.Server.Version}}')
Run 'docker' @('--context','desktop-linux','ps','--format','table {{.Names}}`t{{.Status}}')
Run 'npx' @('--yes','supabase','--version')

Push-Location $work
try {
  Run 'npx' @('--yes','supabase','init')
  $migrations = Join-Path $work 'supabase/migrations'
  New-Item -ItemType Directory -Path $migrations -Force | Out-Null
  # Synthetic legacy baseline only; no business rows or credentials.
  @'
create extension if not exists pgcrypto;
create table if not exists public.items(id text primary key,name text not null,brand text,category text,size text,price numeric not null default 0,note text,updated_at timestamptz default now(),active boolean not null default true);
create table if not exists public.sales(id text primary key,date_iso timestamptz not null default now(),lines jsonb not null,total numeric not null,amount_received numeric,change numeric,created_at timestamptz default now(),created_by uuid);
create table if not exists public.staff(user_id uuid primary key,display_name text not null,role text not null check(role in ('owner','staff')),active boolean not null default true,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
alter table public.items enable row level security; alter table public.sales enable row level security; alter table public.staff enable row level security;
revoke all on all tables in schema public from anon,authenticated;
create or replace function public.is_active_staff() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.staff where user_id=auth.uid() and active); $$;
create or replace function public.is_owner() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.staff where user_id=auth.uid() and active and role='owner'); $$;
grant execute on function public.is_active_staff() to authenticated; grant execute on function public.is_owner() to authenticated;
insert into public.items(id,name,price,active) values('legacy-synthetic','Synthetic Legacy Product',100,true) on conflict do nothing;
insert into public.sales(id,lines,total) values('legacy-sale-synthetic','[]'::jsonb,100) on conflict do nothing;
'@ | Set-Content (Join-Path $migrations '20260101000000_legacy_synthetic.sql')
  Copy-Item (Join-Path $root 'supabase/phase-8a/001_schema.sql') (Join-Path $migrations '20260101000001_phase8a_schema.sql')
  Copy-Item (Join-Path $root 'supabase/phase-8a/004_domain_completion.sql') (Join-Path $migrations '20260101000002_phase8a_domain.sql')
  Copy-Item (Join-Path $root 'supabase/phase-8a/002_security.sql') (Join-Path $migrations '20260101000003_phase8a_security.sql')
  Run 'npx' @('--yes','supabase','start','-x','studio,mailpit,logflare,vector')
  Run 'npx' @('--yes','supabase','db','reset','--local','--yes')
  $checks = Join-Path $root 'supabase/phase-8a/003_verification.sql'
  Run 'npx' @('--yes','supabase','db','query','--local','--file',$checks)
  Log 'RESULT: migrations and verification query completed against disposable local Supabase.'
  Log "REPORT: $report"
} finally {
  Pop-Location
  # Stop only this temporary project; do not remove unrelated containers/volumes.
  try { Push-Location $work; & npx --yes supabase stop --no-backup 2>&1 | Tee-Object -FilePath $report -Append; Pop-Location } catch { }
}
