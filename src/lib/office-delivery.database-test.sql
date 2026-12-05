-- Privileged test runner; every operational write rolls back in the subtransaction.
DO $test$
DECLARE uid uuid; nid uuid; eid uuid; original_proofs integer; rejected boolean;
BEGIN
 SELECT user_id INTO uid FROM public.user_roles r JOIN public.profiles p ON p.id=r.user_id
 WHERE r.role IN ('operacional','administrador') AND p.status_acesso='ativo' LIMIT 1;
 SELECT n.id INTO nid FROM public.notas_fiscais n
 WHERE n.recebida AND n.carga_id IS NULL AND n.planejamento_id IS NULL AND n.status<>'entregue'
 AND NOT EXISTS(SELECT 1 FROM entregas WHERE nota_id=n.id AND resultado='entregue')
 AND NOT EXISTS(SELECT 1 FROM comprovantes WHERE nota_id=n.id AND status='aprovado')
 AND NOT EXISTS(SELECT 1 FROM financeiro WHERE nota_fiscal_id=n.id AND estado_frete IN ('conferido','pronto_faturamento','faturado')) LIMIT 1;
 IF uid IS NULL OR nid IS NULL THEN RAISE EXCEPTION 'Office and available received note required'; END IF;
 BEGIN
   PERFORM set_config('request.jwt.claim.sub',uid::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
   SELECT count(*) INTO original_proofs FROM comprovantes WHERE nota_id=nid;
   eid:=public.baixa_direta_entrega(nid,(now() AT TIME ZONE 'America/Fortaleza')::date);
   IF NOT EXISTS(SELECT 1 FROM entregas WHERE id=eid AND motorista_id IS NULL) THEN RAISE EXCEPTION 'Motorista must be optional'; END IF;
   IF NOT EXISTS(SELECT 1 FROM entregas WHERE id=eid AND veiculo_id IS NULL) THEN RAISE EXCEPTION 'Veiculo must be optional'; END IF;
   IF (SELECT count(*) FROM comprovantes WHERE nota_id=nid)<>original_proofs THEN RAISE EXCEPTION 'Missing canhoto must not create a fake proof'; END IF;
   IF NOT EXISTS(SELECT 1 FROM entregas WHERE id=eid AND confirmada_escritorio AND registrado_por=uid AND resultado='entregue') THEN RAISE EXCEPTION 'Office audit missing'; END IF;
   IF NOT EXISTS(SELECT 1 FROM notas_fiscais WHERE id=nid AND status='entregue' AND carga_id IS NULL) THEN RAISE EXCEPTION 'Delivery status/link incorrect'; END IF;
   IF NOT EXISTS(SELECT 1 FROM financeiro WHERE nota_fiscal_id=nid AND entrega_id=eid AND NOT previsao AND data_entrega IS NOT NULL) THEN RAISE EXCEPTION 'Finance did not read office confirmation'; END IF;
   IF NOT EXISTS(SELECT 1 FROM historico WHERE entidade_id=nid AND user_id=uid AND acao='baixa_direta' AND descricao LIKE '%não anexado%') THEN RAISE EXCEPTION 'History missing'; END IF;
   rejected:=false;
   BEGIN PERFORM public.baixa_direta_entrega(nid,current_date); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%duplicada%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Duplicate delivery accepted'; END IF;
   rejected:=false;
   BEGIN PERFORM public.baixa_direta_entrega(nid,NULL); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%obrigatória%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Missing date accepted'; END IF;
   PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
   PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
   rejected:=false;
   BEGIN PERFORM public.baixa_direta_entrega(nid,current_date); EXCEPTION WHEN OTHERS THEN IF SQLERRM='Acesso não autorizado' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Unauthorized caller accepted'; END IF;
   RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='Rollback successful office delivery checks';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'PASS: optional driver/vehicle/proof; audited delivery; finance; duplicate/date/access guards; all changes rolled back';
 END;
END $test$;