CREATE OR REPLACE FUNCTION public.baixa_direta_entrega(_nota uuid, _data date, _motorista uuid DEFAULT NULL::uuid, _veiculo uuid DEFAULT NULL::uuid, _path text DEFAULT NULL::text, _obs text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n notas_fiscais; c cargas; c_id uuid; e_id uuid; resp text; placa_v text; mot text;
 v_mot uuid; v_veic uuid; em_carga boolean; quando timestamptz; caminho text:=nullif(trim(_path),''); previous_flag text;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_write(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
 IF _data IS NULL THEN RAISE EXCEPTION 'Data da entrega é obrigatória'; END IF;
 IF _data>(now() AT TIME ZONE 'America/Fortaleza')::date THEN RAISE EXCEPTION 'Data de entrega não pode ser futura'; END IF;
 IF caminho IS NOT NULL AND (split_part(caminho,'/',1)<>'escritorio' OR split_part(caminho,'/',2)<>auth.uid()::text OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='comprovantes' AND o.name=caminho)) THEN
   RAISE EXCEPTION 'Canhoto não encontrado no armazenamento; baixa não concluída'; END IF;
 SELECT * INTO n FROM notas_fiscais WHERE id=_nota FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Nota inexistente'; END IF;
 IF n.status='entregue' OR EXISTS(SELECT 1 FROM entregas WHERE nota_id=_nota AND resultado='entregue') OR EXISTS(SELECT 1 FROM comprovantes WHERE nota_id=_nota AND status='aprovado' AND tipo_documento='canhoto') THEN RAISE EXCEPTION 'Nota já entregue: baixa duplicada bloqueada'; END IF;
 IF NOT n.recebida THEN RAISE EXCEPTION 'Nota ainda não recebida no depósito'; END IF;
 em_carga:=n.carga_id IS NOT NULL;
 IF em_carga THEN
   SELECT * INTO c FROM cargas WHERE id=n.carga_id FOR UPDATE;
   IF NOT FOUND OR c.situacao<>'ativa' THEN RAISE EXCEPTION 'Carga de saída inativa: baixa bloqueada'; END IF;
   -- Owner decision (21/12/2026): the office may deliver a note whose load has not left yet; the note stays linked to the load.
   v_mot:=coalesce(c.motorista_id,_motorista); v_veic:=coalesce(c.veiculo_id,_veiculo);
 ELSE v_mot:=_motorista; v_veic:=_veiculo;
 END IF;
 IF v_mot IS NOT NULL THEN
   SELECT nome INTO mot FROM motoristas WHERE id=v_mot AND (ativo OR (em_carga AND id=c.motorista_id));
   IF mot IS NULL THEN RAISE EXCEPTION 'Motorista inválido ou inativo'; END IF;
 END IF;
 IF v_veic IS NOT NULL THEN
   SELECT placa INTO placa_v FROM veiculos WHERE id=v_veic;
   IF placa_v IS NULL THEN RAISE EXCEPTION 'Veículo inválido'; END IF;
 ELSE placa_v:=nullif(trim(coalesce(c.placa,'')),''); END IF;
 SELECT nome INTO resp FROM profiles WHERE id=auth.uid();
 quando:=(_data::timestamp + time '12:00') AT TIME ZONE 'America/Fortaleza';
 IF caminho IS NOT NULL THEN
   c_id:=gen_random_uuid();
   INSERT INTO comprovantes(id,user_id,motorista_id,storage_path,capturado_em,nota_id,carga_id,tipo_documento,triagem,observacoes_documento)
   VALUES(c_id,auth.uid(),v_mot,caminho,now(),_nota,n.carga_id,'canhoto','analisado',coalesce(_obs,''));
 END IF;
 previous_flag:=current_setting('app.baixa_escritorio',true);
 PERFORM set_config('app.baixa_escritorio','1',true);
 INSERT INTO entregas(nota_id,carga_id,data_evento,resultado,observacao,registrado_por,modalidade,motorista_id,veiculo_id,registrado_por_nome,confirmada_escritorio)
 VALUES(_nota,n.carga_id,quando,'entregue',concat_ws(' — ','Baixa manual pelo escritório',CASE WHEN caminho IS NULL THEN 'Sem canhoto anexado' END,nullif(trim(_obs),'')),auth.uid(),CASE WHEN em_carga THEN 'carga' ELSE 'baixa_direta' END,v_mot,v_veic,resp,true) RETURNING id INTO e_id;
 PERFORM set_config('app.baixa_escritorio',coalesce(previous_flag,''),true);
 IF c_id IS NOT NULL THEN
   UPDATE comprovantes SET status='aprovado',data_entrega=quando,revisado_por=auth.uid(),revisado_por_nome=resp,revisado_em=now(),entrega_id=e_id WHERE id=c_id;
 ELSE
   IF NOT EXISTS(SELECT 1 FROM financeiro WHERE nota_fiscal_id=_nota AND estado_frete IN ('conferido','pronto_faturamento','faturado')) THEN
     PERFORM private.prepare_freight(_nota,'Baixa confirmada pelo escritório sem canhoto');
     UPDATE financeiro SET data_entrega=_data,entrega_id=e_id WHERE nota_fiscal_id=_nota AND estado_frete NOT IN ('conferido','pronto_faturamento','faturado');
   END IF;
 END IF;
 UPDATE notas_fiscais SET status='entregue' WHERE id=_nota;
 INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('nota',_nota,CASE WHEN em_carga THEN 'baixa_manual_carga' ELSE 'baixa_direta' END,
 concat('Baixa pelo escritório; NF ',n.numero,' entregue em ',to_char(_data,'DD/MM/YYYY'),'; motorista ',coalesce(mot,'não informado'),'; placa ',coalesce(placa_v,'não informada'),'; canhoto ',CASE WHEN caminho IS NULL THEN 'não anexado' ELSE 'anexado' END,'; por ',coalesce(resp,'usuário')),auth.uid());
 RETURN e_id;
END $function$;