CREATE OR REPLACE FUNCTION public.editar_produto_ocorrencia(_id uuid, _item text, _quantidade numeric, _unidade text, _tipo public.ocorrencia_tipo, _descricao text, _motivo text, _excluir boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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
 IF NOT _excluir AND _tipo IS NULL THEN RAISE EXCEPTION 'Informe o tipo'; END IF;
 PERFORM set_config('app.editar_ocorrencia','on',true);
 IF _excluir THEN
  UPDATE public.ocorrencias SET excluida_em=now(), exclusao_motivo=btrim(_motivo), status='resolvida', resolucao='Excluída: '||btrim(_motivo), observacao_posterior='Exclusão: '||btrim(_motivo) WHERE id=_id;
 ELSE
  UPDATE public.ocorrencias SET item_numero=nullif(_item,''), quantidade=_quantidade, unidade=nullif(btrim(_unidade),''), tipo=_tipo, descricao=coalesce(btrim(_descricao),''), observacao_posterior='Edição: '||btrim(_motivo) WHERE id=_id;
 END IF;
 PERFORM set_config('app.editar_ocorrencia','off',true);
END $$;