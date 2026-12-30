-- Privileged test runner; every write rolls back in the subtransaction (ends with ROLLBACK_OK).
DO $test$
DECLARE uid uuid; n1 uuid; n2 uuid; doc uuid:=gen_random_uuid(); rec uuid:=gen_random_uuid(); p1 text; p2 text; rejected boolean; moves int; fin int;
BEGIN
 SELECT user_id INTO uid FROM public.user_roles r JOIN public.profiles p ON p.id=r.user_id WHERE r.role IN ('operacional','administrador') AND p.status_acesso='ativo' LIMIT 1;
 SELECT id INTO n1 FROM public.notas_fiscais ORDER BY created_at DESC LIMIT 1;
 SELECT id INTO n2 FROM public.notas_fiscais WHERE id<>n1 ORDER BY created_at DESC LIMIT 1;
 IF uid IS NULL OR n1 IS NULL OR n2 IS NULL THEN RAISE EXCEPTION 'Office user and two notes required'; END IF;
 p1:='escritorio/'||uid||'/'||gen_random_uuid()||'.jpg'; p2:='escritorio/'||uid||'/'||gen_random_uuid()||'.jpg';
 BEGIN
   PERFORM set_config('request.jwt.claim.sub',uid::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
   SELECT count(*) INTO moves FROM devolucao_movimentos; SELECT count(*) INTO fin FROM financeiro;

   -- photo must exist in storage under the sender's own folder
   rejected:=false;
   BEGIN PERFORM public.registrar_documento_escritorio(doc,'devolucao',ARRAY[p1]); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%não encontrada%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Missing photo accepted'; END IF;
   INSERT INTO storage.objects(bucket_id,name) VALUES('comprovantes',p1),('comprovantes',p2);

   -- return/refusal document: pending treatment, two pages, origin link, no stock or finance movement
   PERFORM public.registrar_documento_escritorio(doc,'devolucao',ARRAY[p1,p2],'obs teste',n1,'{"numero":"1"}'::jsonb);
   IF NOT EXISTS(SELECT 1 FROM comprovantes WHERE id=doc AND user_id=uid AND motorista_id IS NULL AND tipo_documento='devolucao' AND triagem='pendente' AND origem_envio='escritorio' AND storage_path=p1 AND paginas_extras=ARRAY[p2] AND observacoes_documento='obs teste') THEN RAISE EXCEPTION 'Office document not stored as pending treatment'; END IF;
   IF NOT EXISTS(SELECT 1 FROM documento_vinculos WHERE comprovante_id=doc AND nota_id=n1) THEN RAISE EXCEPTION 'Origin note link missing'; END IF;
   IF NOT EXISTS(SELECT 1 FROM historico WHERE entidade_id=doc AND user_id=uid AND acao='documento_escritorio') THEN RAISE EXCEPTION 'Sender history missing'; END IF;
   IF EXISTS(SELECT 1 FROM devolucoes WHERE comprovante_id=doc) OR (SELECT count(*) FROM devolucao_movimentos)<>moves OR (SELECT count(*) FROM financeiro)<>fin THEN RAISE EXCEPTION 'Sending must not create stock or finance records'; END IF;
   -- retry with the same id is idempotent
   PERFORM public.registrar_documento_escritorio(doc,'devolucao',ARRAY[p1,p2]);
   IF (SELECT count(*) FROM comprovantes WHERE id=doc)<>1 THEN RAISE EXCEPTION 'Retry duplicated the document'; END IF;
   rejected:=false;
   BEGIN PERFORM public.registrar_documento_escritorio(gen_random_uuid(),'canhoto',ARRAY[p1]); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%inválido%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Canhoto accepted through the return entry point'; END IF;
   -- the existing treatment flow accepts the office document as a draft
   PERFORM public.tratar_devolucao(doc,jsonb_build_object('documental','pendente','versao',0,'itens','[]'::jsonb));
   IF NOT EXISTS(SELECT 1 FROM devolucoes WHERE comprovante_id=doc AND documental='pendente') THEN RAISE EXCEPTION 'Existing return treatment did not accept the office document'; END IF;

   -- client unloading receipt: one value for several notes
   PERFORM public.registrar_recibo_descarga_cliente(rec,jsonb_build_object('cliente','Cliente teste','valor',80.5,'data_descarga',(now() AT TIME ZONE 'America/Fortaleza')::date,'comprovante_path',p1,'notas',jsonb_build_array(n1,n2,n1)));
   IF NOT EXISTS(SELECT 1 FROM recibos_descarga_cliente WHERE id=rec AND valor=80.50 AND situacao='nao_cobrado' AND created_by=uid AND NOT cancelado) THEN RAISE EXCEPTION 'Receipt not stored'; END IF;
   IF (SELECT count(*) FROM recibo_descarga_cliente_notas WHERE recibo_id=rec)<>2 THEN RAISE EXCEPTION 'Receipt must link each note once'; END IF;
   IF (SELECT sum(valor) FROM recibos_descarga_cliente WHERE id=rec)<>80.50 OR (SELECT count(*) FROM financeiro)<>fin THEN RAISE EXCEPTION 'Receipt value multiplied or finance entry created'; END IF;
   PERFORM public.registrar_recibo_descarga_cliente(rec,jsonb_build_object('valor',999,'data_descarga',current_date));
   IF (SELECT valor FROM recibos_descarga_cliente WHERE id=rec)<>80.50 THEN RAISE EXCEPTION 'Retry changed the receipt'; END IF;
   rejected:=false;
   BEGIN PERFORM public.registrar_recibo_descarga_cliente(gen_random_uuid(),jsonb_build_object('valor',0,'data_descarga',current_date)); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%valor%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Zero value accepted'; END IF;
   rejected:=false;
   BEGIN PERFORM public.registrar_recibo_descarga_cliente(gen_random_uuid(),jsonb_build_object('valor',10,'data_descarga',current_date+5)); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%futura%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Future date accepted'; END IF;
   rejected:=false;
   BEGIN PERFORM public.atualizar_recibo_descarga_cliente(rec,'cobrado'); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%fatura%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Cobrado accepted without invoice number'; END IF;
   PERFORM public.atualizar_recibo_descarga_cliente(rec,'cobrado',NULL,NULL,'FAT-0001');
   IF (SELECT fatura_numero FROM recibos_descarga_cliente WHERE id=rec)<>'FAT-0001' THEN RAISE EXCEPTION 'Invoice number not stored'; END IF;
   PERFORM public.atualizar_recibo_descarga_cliente(rec,'recebido');
   IF NOT EXISTS(SELECT 1 FROM recibos_descarga_cliente WHERE id=rec AND situacao='recebido' AND cobrado_em IS NOT NULL AND recebido_em IS NOT NULL AND fatura_numero='FAT-0001') THEN RAISE EXCEPTION 'Receipt situation dates missing'; END IF;
   IF (SELECT count(*) FROM historico WHERE entidade_id=rec AND user_id=uid)<3 THEN RAISE EXCEPTION 'Receipt history missing'; END IF;

   -- a caller without office access is refused everywhere
   PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
   rejected:=false;
   BEGIN PERFORM public.registrar_recibo_descarga_cliente(gen_random_uuid(),jsonb_build_object('valor',10,'data_descarga',current_date)); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%não autorizado%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Unauthorized receipt accepted'; END IF;
   rejected:=false;
   BEGIN PERFORM public.registrar_documento_escritorio(gen_random_uuid(),'recusa',ARRAY[p1]); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%não autorizado%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Unauthorized document accepted'; END IF;
   rejected:=false;
   BEGIN PERFORM public.atualizar_recibo_descarga_cliente(rec,'nao_cobrado'); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%não autorizado%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Unauthorized situation change accepted'; END IF;
   RAISE EXCEPTION 'ROLLBACK_OK';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'ROLLBACK_OK' THEN RAISE; END IF;
 END;
END $test$;
