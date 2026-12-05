ALTER TABLE public.ocorrencias ADD COLUMN excluida_em timestamptz, ADD COLUMN exclusao_motivo text;
CREATE OR REPLACE FUNCTION public.tg_occurrence_item() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n public.notas_fiscais; i jsonb; editing boolean := current_setting('app.editar_ocorrencia',true)='on' AND private.can_write(auth.uid());
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.carga_entrada_id IS DISTINCT FROM OLD.carga_entrada_id OR NEW.chave_nfe IS DISTINCT FROM OLD.chave_nfe OR NEW.nota_id IS DISTINCT FROM OLD.nota_id THEN RAISE EXCEPTION 'Identidade da ocorrência preservada'; END IF;
  IF OLD.excluida_em IS NOT NULL AND to_jsonb(NEW)-'updated_at' IS DISTINCT FROM to_jsonb(OLD)-'updated_at' THEN RAISE EXCEPTION 'Ocorrência excluída: histórico preservado'; END IF;
  IF (NEW.item_numero IS DISTINCT FROM OLD.item_numero OR NEW.produto_codigo IS DISTINCT FROM OLD.produto_codigo OR NEW.produto_descricao IS DISTINCT FROM OLD.produto_descricao OR NEW.quantidade_item IS DISTINCT FROM OLD.quantidade_item OR NEW.excluida_em IS DISTINCT FROM OLD.excluida_em OR NEW.exclusao_motivo IS DISTINCT FROM OLD.exclusao_motivo) AND NOT coalesce(editing,false) THEN RAISE EXCEPTION 'Use a edição autorizada da ocorrência'; END IF;
 ELSE
  IF NEW.excluida_em IS NOT NULL OR NEW.exclusao_motivo IS NOT NULL THEN RAISE EXCEPTION 'Não é permitido criar ocorrência excluída'; END IF;
 END IF;
 SELECT * INTO n FROM public.notas_fiscais WHERE id=NEW.nota_id FOR UPDATE;
 IF NEW.item_numero IS NOT NULL THEN
  SELECT value INTO i FROM jsonb_array_elements(n.itens_xml) WHERE value->>'numero'=NEW.item_numero;
  IF i IS NULL THEN RAISE EXCEPTION 'Produto não pertence à nota fiscal'; END IF;
  IF NEW.quantidade IS NULL OR NEW.quantidade<=0 OR NEW.quantidade::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Informe quantidade afetada positiva'; END IF;
  NEW.produto_codigo:=i->>'codigo'; NEW.produto_descricao:=i->>'descricao'; NEW.quantidade_item:=(i->>'quantidade')::numeric; NEW.unidade:=i->>'unidade';
 ELSIF TG_OP='UPDATE' AND coalesce(editing,false) THEN
  NEW.produto_codigo:=NULL; NEW.produto_descricao:=NULL; NEW.quantidade_item:=NULL;
 END IF;
 IF TG_OP='INSERT' THEN NEW.carga_entrada_id:=n.carga_entrada_id; NEW.chave_nfe:=n.chave_nfe; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION public.editar_produto_ocorrencia(_id uuid, _item text, _quantidade numeric, _unidade text, _tipo public.ocorrencia_tipo, _descricao text, _motivo text, _excluir boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.ocorrencias; nid uuid;
BEGIN
 IF NOT coalesce(private.can_write(auth.uid()),false) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
 IF nullif(btrim(_motivo),'') IS NULL THEN RAISE EXCEPTION 'Informe o motivo da alteração'; END IF;
 SELECT nota_id INTO nid FROM public.ocorrencias WHERE id=_id;
 PERFORM 1 FROM public.notas_fiscais WHERE id=nid FOR UPDATE;
 SELECT * INTO o FROM public.ocorrencias WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Ocorrência não encontrada'; END IF;
 IF o.excluida_em IS NOT NULL THEN RAISE EXCEPTION 'Ocorrência já excluída'; END IF;
 IF NOT _excluir AND (_quantidade<0 OR _quantidade::text IN ('NaN','Infinity','-Infinity')) THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
 IF NOT _excluir AND (nullif(btrim(_descricao),'') IS NULL OR _tipo IS NULL) THEN RAISE EXCEPTION 'Informe o tipo e a descrição'; END IF;
 PERFORM set_config('app.editar_ocorrencia','on',true);
 IF _excluir THEN
  UPDATE public.ocorrencias SET excluida_em=now(), exclusao_motivo=btrim(_motivo), status='resolvida', resolucao='Excluída: '||btrim(_motivo), observacao_posterior='Exclusão: '||btrim(_motivo) WHERE id=_id;
 ELSE
  UPDATE public.ocorrencias SET item_numero=nullif(_item,''), quantidade=_quantidade, unidade=nullif(btrim(_unidade),''), tipo=_tipo, descricao=btrim(_descricao), observacao_posterior='Edição: '||btrim(_motivo) WHERE id=_id;
 END IF;
 PERFORM set_config('app.editar_ocorrencia','off',true);
END $$;
REVOKE ALL ON FUNCTION public.editar_produto_ocorrencia(uuid,text,numeric,text,public.ocorrencia_tipo,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.editar_produto_ocorrencia(uuid,text,numeric,text,public.ocorrencia_tipo,text,text,boolean) TO authenticated;
COMMENT ON COLUMN public.ocorrencias.excluida_em IS 'Exclusão lógica pelo escritório: registro e eventos preservados permanentemente';