CREATE OR REPLACE FUNCTION public.vincular_devolucao_nota(_devolucao uuid, _nota uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid:=auth.uid(); d devolucoes; n notas_fiscais;
BEGIN
  IF NOT private.can_write(uid) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  SELECT * INTO d FROM devolucoes WHERE id=_devolucao FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Devolução não encontrada'; END IF;
  IF d.nota_origem_id IS NOT NULL THEN RAISE EXCEPTION 'Devolução D% já está vinculada a uma nota de origem', d.controle; END IF;
  SELECT * INTO n FROM notas_fiscais WHERE id=_nota;
  IF NOT FOUND THEN RAISE EXCEPTION 'Nota de origem não encontrada'; END IF;
  IF d.numero_nf<>'' AND EXISTS(SELECT 1 FROM devolucoes x WHERE x.id<>d.id AND x.numero_nf=d.numero_nf AND x.nota_origem_id=_nota) THEN RAISE EXCEPTION 'Já existe devolução com a NF % para esta nota de origem', d.numero_nf; END IF;
  UPDATE devolucoes SET nota_origem_id=_nota, fornecedor=CASE WHEN fornecedor='' THEN n.fornecedor ELSE fornecedor END, cliente=CASE WHEN cliente='' THEN n.cliente ELSE cliente END, updated_at=now() WHERE id=_devolucao;
  INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES
    ('devolucao',d.id,'vinculo',format('Devolução D%s vinculada à NF de origem %s', d.controle, n.numero),uid),
    ('nota',n.id,'devolucao',format('Devolução D%s vinculada a esta nota', d.controle),uid);
END $$;