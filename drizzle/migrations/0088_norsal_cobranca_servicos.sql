CREATE OR REPLACE FUNCTION public.enviar_cobranca_norsal(_financeiros uuid[],_data date,_obs text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid; f record; descarga numeric:=0; diaria numeric:=0; v_extras jsonb:='[]'::jsonb; v numeric; dv numeric;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF coalesce(cardinality(_financeiros),0)=0 THEN RAISE EXCEPTION 'Selecione as notas'; END IF;
 FOR f IN SELECT fi.*,fo.cnpj FROM financeiro fi LEFT JOIN fornecedores fo ON fo.id=fi.fornecedor_id WHERE fi.id=ANY(_financeiros) ORDER BY fi.id FOR UPDATE OF fi LOOP
  IF regexp_replace(coalesce(f.cnpj,''),'\D','','g') <> '08249021001129' THEN RAISE EXCEPTION 'Esta cobrança é exclusiva da NORSAL'; END IF;
  v:=private.lopes_descarga(f.nota_fiscal_id);
  SELECT coalesce(s.diaria,0) INTO dv FROM nota_servicos s WHERE s.nota_id=f.nota_fiscal_id;
  dv:=coalesce(dv,0); descarga:=descarga+v; diaria:=diaria+dv;
  IF v>0 THEN v_extras:=v_extras||jsonb_build_array(jsonb_build_object('descricao','Descarga NF '||(select numero from notas_fiscais where id=f.nota_fiscal_id),'nota_id',f.nota_fiscal_id,'valor',v)); END IF;
  IF dv>0 THEN v_extras:=v_extras||jsonb_build_array(jsonb_build_object('descricao','Diária NF '||(select numero from notas_fiscais where id=f.nota_fiscal_id),'nota_id',f.nota_fiscal_id,'valor',dv)); END IF;
 END LOOP;
 cid:=public.enviar_cobranca(_financeiros,_data,_obs);
 UPDATE cobrancas SET valor_total=round(valor_total+descarga+diaria,2),extras=v_extras WHERE id=cid;
 INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',cid,'extras',format('NORSAL: descarga %s e diária %s somadas após o frete, sem recalcular imposto',descarga,diaria),auth.uid());
 RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.enviar_cobranca_norsal(uuid[],date,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.enviar_cobranca_norsal(uuid[],date,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.tg_norsal_servico_lock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE f record;
BEGIN
 FOR f IN SELECT fi.id FROM financeiro fi JOIN fornecedores fo ON fo.id=fi.fornecedor_id WHERE fi.nota_fiscal_id=NEW.nota_id AND regexp_replace(fo.cnpj,'\D','','g')='08249021001129' ORDER BY fi.id FOR UPDATE OF fi LOOP
  IF EXISTS(SELECT 1 FROM cobranca_itens WHERE financeiro_id=f.id AND ativo) THEN RAISE EXCEPTION 'Nota já enviada para cobrança: desfaça o envio para alterar serviços'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER norsal_servico_lock BEFORE INSERT OR UPDATE ON public.nota_servicos FOR EACH ROW EXECUTE FUNCTION public.tg_norsal_servico_lock();