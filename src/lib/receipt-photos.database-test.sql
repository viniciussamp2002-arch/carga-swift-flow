-- Privileged test runner; every write rolls back in the subtransaction (ends with ROLLBACK_OK).
DO $test$
DECLARE uid uuid; n1 uuid; foto uuid:=gen_random_uuid(); rec uuid:=gen_random_uuid(); p1 text; rejected boolean; cnt int; v numeric; pth text;
BEGIN
 SELECT user_id INTO uid FROM public.user_roles r JOIN public.profiles p ON p.id=r.user_id WHERE r.role IN ('operacional','administrador') AND p.status_acesso='ativo' LIMIT 1;
 SELECT id INTO n1 FROM public.notas_fiscais ORDER BY created_at DESC LIMIT 1;
 IF uid IS NULL OR n1 IS NULL THEN RAISE EXCEPTION 'Office user and one note required'; END IF;
 p1:='escritorio/'||uid||'/'||gen_random_uuid()||'.jpg';
 BEGIN
   PERFORM set_config('request.jwt.claim.sub',uid::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
   INSERT INTO storage.objects(bucket_id,name) VALUES('comprovantes',p1);
   SELECT count(*) INTO cnt FROM public.recibos_descarga_cliente;
   -- Photo only: pending, and no receipt (no value) is created.
   PERFORM public.enviar_foto_recibo_descarga(foto,p1,'sem nota');
   PERFORM public.enviar_foto_recibo_descarga(foto,p1,'repetido');
   IF (SELECT count(*) FROM public.recibo_descarga_fotos WHERE storage_path=p1 AND recibo_id IS NULL AND NOT descartado)<>1 THEN RAISE EXCEPTION 'Pending photo not stored once'; END IF;
   IF (SELECT count(*) FROM public.recibos_descarga_cliente)<>cnt THEN RAISE EXCEPTION 'Pending photo created a receipt'; END IF;
   -- Assignment needs a note.
   rejected:=false;
   BEGIN PERFORM public.atribuir_foto_recibo_descarga(foto,rec,jsonb_build_object('valor',50,'data_descarga',(now() AT TIME ZONE 'America/Fortaleza')::date,'notas','[]'::jsonb)); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%nota fiscal%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Assignment without note accepted'; END IF;
   -- Assignment creates one receipt with the photo and the typed value.
   PERFORM public.atribuir_foto_recibo_descarga(foto,rec,jsonb_build_object('valor',50,'data_descarga',(now() AT TIME ZONE 'America/Fortaleza')::date,'notas',jsonb_build_array(n1),'comprovante_path','escritorio/outro/x.jpg'));
   SELECT valor,comprovante_path INTO v,pth FROM public.recibos_descarga_cliente WHERE id=rec;
   IF v<>50 OR pth<>p1 THEN RAISE EXCEPTION 'Receipt not created from the photo'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.recibo_descarga_cliente_notas WHERE recibo_id=rec AND nota_id=n1) THEN RAISE EXCEPTION 'Note not linked'; END IF;
   -- The same photo cannot become a second receipt, nor be discarded afterwards.
   rejected:=false;
   BEGIN PERFORM public.atribuir_foto_recibo_descarga(foto,gen_random_uuid(),jsonb_build_object('valor',70,'data_descarga',(now() AT TIME ZONE 'America/Fortaleza')::date,'notas',jsonb_build_array(n1))); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%já foi atribuída%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Photo assigned twice'; END IF;
   rejected:=false;
   BEGIN PERFORM public.descartar_foto_recibo_descarga(foto,'teste'); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%já foi atribuída%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Assigned photo discarded'; END IF;
   IF (SELECT count(*) FROM public.recibos_descarga_cliente)<>cnt+1 THEN RAISE EXCEPTION 'Unexpected receipt count'; END IF;
   RAISE EXCEPTION 'ROLLBACK_OK';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'ROLLBACK_OK' THEN RAISE; END IF;
 END;
END $test$;
SELECT 'ROLLBACK_OK' AS resultado, (SELECT count(*) FROM public.recibo_descarga_fotos) AS fotos_gravadas;
