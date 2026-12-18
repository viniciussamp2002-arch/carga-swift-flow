CREATE OR REPLACE FUNCTION private.lopes_descarga(_nota uuid) RETURNS numeric LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT coalesce((select descarga from nota_servicos where nota_id=_nota), (select sum(floor(r.valor*100 / x.qtd)/100 + case when x.pos <= mod(round(r.valor*100)::bigint,x.qtd) then 0.01 else 0 end) from recibos_descarga_cliente r join (select recibo_id,nota_id,count(*) over(partition by recibo_id) as qtd,row_number() over(partition by recibo_id order by nota_id) as pos from recibo_descarga_cliente_notas) x on x.recibo_id=r.id where not r.cancelado and x.nota_id=_nota),0);
$$;
REVOKE ALL ON FUNCTION private.lopes_descarga(uuid) FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.enviar_cobranca_lopes(_financeiros uuid[],_data date,_obs text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid; f record; descarga numeric:=0; diaria numeric:=0; extras jsonb:='[]'::jsonb; v numeric; dv numeric;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF coalesce(cardinality(_financeiros),0)=0 THEN RAISE EXCEPTION 'Selecione as notas'; END IF;
 FOR f IN SELECT fi.*,fo.cnpj FROM financeiro fi LEFT JOIN fornecedores fo ON fo.id=fi.fornecedor_id WHERE fi.id=ANY(_financeiros) ORDER BY fi.id FOR UPDATE OF fi LOOP
  IF regexp_replace(coalesce(f.cnpj,''),'\D','','g') <> '74175159000183' THEN RAISE EXCEPTION 'Esta cobrança é exclusiva do Lopes'; END IF;
  v:=private.lopes_descarga(f.nota_fiscal_id);
  SELECT coalesce(s.diaria,0) INTO dv FROM nota_servicos s WHERE s.nota_id=f.nota_fiscal_id;
  dv:=coalesce(dv,0); descarga:=descarga+v; diaria:=diaria+dv;
  IF v>0 THEN extras:=extras||jsonb_build_array(jsonb_build_object('descricao','Descarga NF '||(select numero from notas_fiscais where id=f.nota_fiscal_id),'nota_id',f.nota_fiscal_id,'valor',v)); END IF;
  IF dv>0 THEN extras:=extras||jsonb_build_array(jsonb_build_object('descricao','Diária NF '||(select numero from notas_fiscais where id=f.nota_fiscal_id),'nota_id',f.nota_fiscal_id,'valor',dv)); END IF;
 END LOOP;
 cid:=public.enviar_cobranca(_financeiros,_data,_obs);
 UPDATE cobrancas SET valor_total=round(valor_total+descarga+diaria,2),extras=extras WHERE id=cid;
 INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',cid,'extras',format('Lopes: descarga %s e diária %s somadas ao frete',descarga,diaria),auth.uid());
 RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.enviar_cobranca_lopes(uuid[],date,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.enviar_cobranca_lopes(uuid[],date,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.tg_lopes_servico_lock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE f record;
BEGIN
 FOR f IN SELECT fi.id FROM financeiro fi JOIN fornecedores fo ON fo.id=fi.fornecedor_id WHERE fi.nota_fiscal_id=NEW.nota_id AND regexp_replace(fo.cnpj,'\D','','g')='74175159000183' ORDER BY fi.id FOR UPDATE OF fi LOOP
  IF EXISTS(SELECT 1 FROM cobranca_itens WHERE financeiro_id=f.id AND ativo) THEN RAISE EXCEPTION 'Nota já enviada para cobrança: desfaça o envio para alterar serviços'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER lopes_servico_lock BEFORE INSERT OR UPDATE ON public.nota_servicos FOR EACH ROW EXECUTE FUNCTION public.tg_lopes_servico_lock();