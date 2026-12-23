- Notes with `recebida=false` belong to an inbound load (`cargas_entrada`) and are hidden from the depot; only the `confirmar_chegada` RPC flips them, so receipt is idempotent.
- Scheduling links (`agendamentos`, unique per nota) are created by a DB trigger matching `cnpj_destinatario` against `clientes_agendamento`; never insert them from the client.
- Ocorrências live in one `ocorrencias` table (origem recebimento|entrega) linked by nota_id; every module shows them via `OcorrenciaBadge` from src/components/Ocorrencias.tsx — never copy them per module. Grouping by client in Cargas de Entrada is UI-only.
- All XML entry points use the shared import validator and persist one row per fiscal note; import-group IDs and recipient/load keys organize presentation without merging fiscal records, while the database trigger protects current and legacy access keys under concurrent writes.

- Occurrence identity, resolution timestamps and append-only audit events are recorded by database triggers; browser updates cannot omit or spoof operational history.
- Receiving checklists and issued documents use restricted, append-only version snapshots; database triggers assign authors and serialize versions, while PDFs are generated lazily in the browser from saved snapshots without creating finance entries.
- Load lifecycle is independent of transport status; deletion is a retained tombstone, and database triggers serialize relationship writes against load locks to prevent operational history from being erased or newly attached to excluded loads.
- Archiving or cancelling an already received inbound load preserves downstream depot operations; lock its inbound link and receipt identity without freezing unrelated delivery fields.

- Driver receipt photos queue in IndexedDB per account and are removed locally only after the server row exists; only office RPCs (aprovar/rejeitar_comprovante) finalize proofs and create deliveries, so AI and drivers can never approve.
- The office review queue includes every pending document type; explicit classification through the existing triage RPC precedes canhoto approval, preserving server validation of the driver's load.
- CPF sign-in resolves a private random identifier on the server and approvals use a transactional administrator RPC; browser metadata must never grant access.
- Freight rules and per-note calculations are immutable version snapshots; import-time financial previews are non-billable until office proof approval, and closure blocks recalculation to preserve billed amounts.
- XML product arrays are immutable fiscal snapshots keyed by nItem; legacy recovery matches the access key and only fills empty arrays, avoiding duplicate fiscal notes.
- Item occurrences use the existing occurrence table and server-derived item identity; unloading receipts preserve payment and multimodal charge snapshots with server-recalculated totals.
- Receiving occurrence reports snapshot existing occurrences with database-validated load links; private signed files are append-only versions tied to an issued receipt or report, so uploads cannot alter operational or monetary data.
- Receiving reports total only the latest receipt version per load, excluding cancelled versions without reviving superseded receipts; reprints and signed attachments never add value.
- Driver images use an authenticated server function that validates ownership and an open load before delivering bytes; drivers cannot mint reusable Storage URLs, preventing finalized-load access.
- Returns preserve fiscal item snapshots and use office-only transactional RPCs with item/load locks, idempotency keys and append-only movement ledgers; sending information never creates or withdraws physical stock.
- Notification dismissals are user-owned durable event keys; schedule version/state changes create distinct events without deleting operational records.
- Financial city simulation and persisted calculations share the same destination-rule resolver so disabled components and city replacement tariffs behave identically.
- Office delivery (loose and dispatched-load notes, keeping the load link) uses transactional baixa_direta_entrega with a required canhoto and proof approval triggers; no fictitious load, so finance and Notas Entregues stay consistent.
- Inbound printing projects load and fiscal-note fields through a shared browser-safe column registry so column selection changes only the report, never operational records.
- Column filters use the shared Excel-style `FilterPopover`/`FilterTh` (src/components/ColumnFilter.tsx) with `cascadeOptions`, so every screen filters the same way.
- NF and outbound-load numbers open the single shared consultation panel (`NotaLink`/`CargaLink` → `ConsultaHost` in src/components/Consulta.tsx), keyed by record id, so every module shows the same summary.
- Client display names come from `useClientAliases` (alias by normalized CNPJ); scheduling uses `necessita_agendamento`, independent of the alias.
- Freight billing uses office RPCs (enviar_cobranca, registrar/estornar pagamento, cancelar_cobranca) with append-only payments; stages are derived, and billed notes block freight recalculation.
- Paquetá charges go through `enviar_cobranca_paqueta`; its insert trigger requires title, boleto number and due date, and the update trigger keeps those sent identifiers immutable while legacy charges retain their payment flow.
- Outbound map sequence/grouping lives in `cargas.mapa_layout` (via salvar_mapa_carga), never alters notes; printing never dispatches and shows open occurrences unsaved.
- Freight consultation shares `FreightConsultation`/`finance-summary` and the current `financeiro.calculo_id`; null totals stay pending and operational maps never expose freight.
- Driver load lists use `portal_cargas`; drivers have no direct `cargas` SELECT, keeping map expenses inaccessible while their open-load notes remain available.
- Grouped XML views join only notes sharing `grupo_importacao` (importGroupKey); same client from different imports never merges.

- `limites_inclusivos` marks new integer freight bands; normalize only drafts and preserve legacy snapshot semantics.
- Saving a freight rule never recalculates; `recalcular_fretes_pendentes` prices only a supplier's notes lacking a total.
- Picklist sums `itens_xml` by supplier+code+unit; itemless notes listed.
- Both Piracanjuba suppliers use immutable sent-document snapshots on `cobranca_itens`, charge titles via `enviar_cobranca_titulo`, and selected-document settlement via `quitar_documentos_cobranca`; append-only `cobranca_pagamento_itens` allocates the existing payment ledger, so per-document settlement cannot pay other documents. Shared finance consumers use `itemPayments` for exact allocations, retaining proportional handling only for legacy unallocated payments.
- Controle de Frota (`/frota`) and RH/Administrativo (`/rh`) live in `src/components/archive` with files in the private `arquivo` bucket (`frota/` office, `rh/` admin-only via `private.is_admin`); validity alerts come only from `expiry.ts`/`useExpiryAlerts`, and a tire's place changes only through append-only `frota_pneu_movimentos`, so these areas never touch operational, fiscal or finance records.
- Themes are classes on `<html>` (`:root` = Executive default, `.theme-classic`, `.dark` = Executive Dark) with every colour as a token in `src/styles.css`; coloured text uses `text-*-ink`/`text-*-tint-foreground`, never the vivid fill token, and `useTheme` saves the choice in `profiles.tema` — so a new screen follows all three themes without per-page colours.

- Canhoto photo corrections use append-only `canhoto_foto_versoes` via an office-only locking RPC; readers use `currentCanhotoPath`, preserving proof identity, delivery and financial snapshots.

- Inbound note corrections use authenticated server functions with the configured secret and a service-role-only transactional RPC; preserved version snapshots and database locks keep password checks out of the browser and protect operational history.
