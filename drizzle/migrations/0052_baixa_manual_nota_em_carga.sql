CREATE OR REPLACE FUNCTION public.baixa_direta_entrega(_nota uuid, _data date, _motorista uuid DEFAULT NULL, _veiculo uuid DEFAULT NULL, _path text DEFAULT NULL, _obs text DEFAULT '')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n notas_fiscais; c cargas; c_id uuid := gen_random_uuid(); e_id uuid; resp text; placa_v text; mot text;
        v_mot uuid; v_veic uuid; em_carga boolean; quando timestamptz;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_write(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
 IF _data IS NULL OR coalesce(_path,'')='' THEN RAISE EXCEPTION 'Data da entrega e canhoto são obrigatórios'; END IF;
 IF _data > (now() AT TIME ZONE 'America/Fortaleza')::date THEN RAISE EXCEPTION 'Data de entrega não pode ser futura'; END IF;
 IF split_part(_path,'/',1)<>'escritorio' OR split_part(_path,'/',2)<>auth.uid()::text
    OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='comprovantes' AND o.name=_path) THEN
   RAISE EXCEPTION 'Canhoto não encontrado no armazenamento; baixa não concluída'; END IF;
 SELECT * INTO n FROM notas_fiscais WHERE id=_nota FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Nota inexistente'; END IF;
 IF n.status='entregue' OR EXISTS(SELECT 1 FROM entregas x WHERE x.nota_id=_nota AND x.resultado='entregue')
    OR EXISTS(SELECT 1 FROM comprovantes x WHERE x.nota_id=_nota AND x.status='aprovado' AND x.tipo_documento='canhoto') THEN
   RAISE EXCEPTION 'Nota já entregue: baixa duplicada bloqueada'; END IF;
 IF NOT n.recebida THEN RAISE EXCEPTION 'Nota ainda não recebida no depósito'; END IF;
 em_carga := n.carga_id IS NOT NULL;
 IF em_carga THEN
   SELECT * INTO c FROM cargas WHERE id=n.carga_id FOR UPDATE;
   IF c.situacao<>'ativa' THEN RAISE EXCEPTION 'Carga de saída inativa: baixa bloqueada'; END IF;
   IF c.status NOT IN ('em_rota','finalizada') THEN
     RAISE EXCEPTION 'A carga ainda não saiu: coloque a carga em rota ou retire a nota da carga antes da baixa'; END IF;
   v_mot := coalesce(c.motorista_id,_motorista);
   v_veic := coalesce(c.veiculo_id,_veiculo);
 ELSE
   v_mot := _motorista; v_veic := _veiculo;
   IF v_veic IS NULL THEN RAISE EXCEPTION 'Data, motorista, placa e canhoto são obrigatórios'; END IF;
 END IF;
 IF v_mot IS NULL THEN RAISE EXCEPTION 'Informe o motorista da entrega'; END IF;
 SELECT m.nome INTO mot FROM motoristas m WHERE m.id=v_mot AND (m.ativo OR (em_carga AND m.id=c.motorista_id));
 IF mot IS NULL THEN RAISE EXCEPTION 'Motorista inválido ou inativo'; END IF;
 IF v_veic IS NOT NULL THEN
   SELECT v.placa INTO placa_v FROM veiculos v WHERE v.id=v_veic;
   IF placa_v IS NULL THEN RAISE EXCEPTION 'Veículo inválido'; END IF;
 ELSE
   placa_v := nullif(trim(coalesce(c.placa,'')),'');
 END IF;
 SELECT p.nome INTO resp FROM profiles p WHERE p.id=auth.uid();
 quando := (_data::timestamp + time '12:00') AT TIME ZONE 'America/Fortaleza';
 INSERT INTO comprovantes(id,user_id,motorista_id,storage_path,capturado_em,nota_id,carga_id,tipo_documento,triagem,observacoes_documento)
  VALUES(c_id,auth.uid(),v_mot,_path,now(),_nota,n.carga_id,'canhoto','analisado',coalesce(_obs,''));
 INSERT INTO entregas(nota_id,carga_id,data_evento,resultado,observacao,registrado_por,modalidade,motorista_id,veiculo_id,registrado_por_nome)
  VALUES(_nota,n.carga_id,quando,'entregue',
    CASE WHEN em_carga THEN concat_ws(' — ','Baixa manual pelo escritório',nullif(trim(coalesce(_obs,'')),'')) ELSE nullif(_obs,'') END,
    auth.uid(),CASE WHEN em_carga THEN 'carga' ELSE 'baixa_direta' END,v_mot,v_veic,resp) RETURNING id INTO e_id;
 UPDATE comprovantes SET status='aprovado',data_entrega=quando,revisado_por=auth.uid(),revisado_por_nome=resp,revisado_em=now(),entrega_id=e_id WHERE id=c_id;
 UPDATE notas_fiscais SET status='entregue' WHERE id=_nota;
 INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('nota',_nota,
  CASE WHEN em_carga THEN 'baixa_manual_carga' ELSE 'baixa_direta' END,
  CASE WHEN em_carga THEN 'Baixa manual pelo escritório (Carga #'||c.numero||')' ELSE 'Baixa direta pelo escritório' END
   ||'; NF '||n.numero||' entregue em '||to_char(_data,'DD/MM/YYYY')||' — motorista '||mot||', placa '||coalesce(placa_v,'não informada')||' — por '||coalesce(resp,'usuário'),auth.uid());
 RETURN e_id;
END $$;
REVOKE ALL ON FUNCTION public.baixa_direta_entrega(uuid,date,uuid,uuid,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.baixa_direta_entrega(uuid,date,uuid,uuid,text,text) TO authenticated;