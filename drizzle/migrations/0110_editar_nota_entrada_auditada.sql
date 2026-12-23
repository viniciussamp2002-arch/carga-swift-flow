CREATE TABLE public.nota_edicao_versoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nota_id uuid NOT NULL, carga_entrada_id uuid NOT NULL, anterior jsonb NOT NULL, atual jsonb NOT NULL, motivo text NOT NULL, autor uuid NOT NULL, criado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.nota_edicao_versoes TO authenticated;
GRANT ALL ON public.nota_edicao_versoes TO service_role;
ALTER TABLE public.nota_edicao_versoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY office_read ON public.nota_edicao_versoes FOR SELECT TO authenticated USING(private.can_write(auth.uid()));
CREATE INDEX nota_edicao_versoes_nota ON public.nota_edicao_versoes(nota_id,criado_em);
CREATE INDEX nota_edicao_versoes_carga ON public.nota_edicao_versoes(carga_entrada_id);
CREATE FUNCTION private.preserve_note_edit_version() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$ BEGIN RAISE EXCEPTION 'Versões de edição são permanentes'; END $$;
CREATE TRIGGER preserve_note_edit_version BEFORE UPDATE OR DELETE ON public.nota_edicao_versoes FOR EACH ROW EXECUTE FUNCTION private.preserve_note_edit_version();
CREATE FUNCTION public.editar_nota_entrada_servidor(_autor uuid,_nota uuid,_carga uuid,_esperado timestamptz,_dados jsonb,_motivo text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n public.notas_fiscais; changed public.notas_fiscais; c public.cargas_entrada; ids uuid[]; v_id uuid; r record; fields text[]:=ARRAY['numero','serie','data_emissao','chave_nfe','fornecedor','cnpj_emissor','cliente','cnpj_destinatario','cidade','uf','regiao','peso','volumes','valor','observacoes'];
BEGIN
 IF _autor IS NULL OR NOT coalesce(private.can_write(_autor),false) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF length(btrim(coalesce(_motivo,'')))<3 THEN RAISE EXCEPTION 'Informe o motivo da correção'; END IF;
 SELECT * INTO c FROM cargas_entrada WHERE id=_carga FOR UPDATE;
 IF NOT FOUND OR c.situacao<>'ativa' OR c.status='cancelada' THEN RAISE EXCEPTION 'Carga inativa: edição bloqueada'; END IF;
 PERFORM 1 FROM notas_fiscais WHERE carga_entrada_id=_carga ORDER BY id FOR UPDATE;
 SELECT * INTO n FROM notas_fiscais WHERE id=_nota AND carga_entrada_id=_carga;
 IF NOT FOUND THEN RAISE EXCEPTION 'Nota não encontrada nesta carga'; END IF;
 IF _esperado IS NULL OR n.updated_at IS DISTINCT FROM _esperado THEN RAISE EXCEPTION 'A nota foi alterada por outra pessoa. Feche e abra novamente a edição'; END IF;
 SELECT array_agg(id ORDER BY id) INTO ids FROM notas_fiscais WHERE id=_nota OR (n.grupo_importacao IS NOT NULL AND grupo_importacao=n.grupo_importacao);
 PERFORM 1 FROM financeiro WHERE nota_fiscal_id=ANY(ids) ORDER BY id FOR UPDATE;
 IF n.planejamento_id IS NOT NULL OR n.romaneio_id IS NOT NULL OR n.carga_id IS NOT NULL OR n.status<>'disponivel' OR EXISTS(SELECT 1 FROM entregas WHERE nota_id=_nota) OR EXISTS(SELECT 1 FROM comprovantes WHERE nota_fiscal_id=_nota) OR EXISTS(SELECT 1 FROM devolucoes WHERE nota_origem_id=_nota) OR EXISTS(SELECT 1 FROM carga_retornos WHERE nota_id=_nota) OR EXISTS(SELECT 1 FROM nota_refaturas WHERE nota_origem_id=_nota OR nota_nova_id=_nota) THEN RAISE EXCEPTION 'Nota com movimentação: edição bloqueada para preservar a operação'; END IF;
 IF EXISTS(SELECT 1 FROM financeiro f WHERE f.nota_fiscal_id=ANY(ids) AND (NOT f.previsao OR f.valor_manual IS NOT NULL OR f.estado_frete IN ('conferido','pronto_faturamento','faturado') OR EXISTS(SELECT 1 FROM cobranca_itens i WHERE i.financeiro_id=f.id AND i.ativo))) THEN RAISE EXCEPTION 'Nota ou grupo com frete fechado, manual ou enviado: edição bloqueada'; END IF;
 IF EXISTS(SELECT 1 FROM checklists_recebimento WHERE carga_entrada_id=_carga) OR EXISTS(SELECT 1 FROM documentos_recebimento WHERE carga_entrada_id=_carga) OR EXISTS(SELECT 1 FROM relatorios_ocorrencias_recebimento WHERE carga_entrada_id=_carga) THEN RAISE EXCEPTION 'Carga com documento emitido: edição bloqueada para preservar os documentos'; END IF;
 IF EXISTS(SELECT 1 FROM agendamentos WHERE nota_id=_nota) AND (_dados->>'cnpj_destinatario' IS DISTINCT FROM n.cnpj_destinatario OR _dados->>'cliente' IS DISTINCT FROM n.cliente OR _dados->>'cidade' IS DISTINCT FROM n.cidade OR _dados->>'uf' IS DISTINCT FROM n.uf) THEN RAISE EXCEPTION 'Nota com agendamento: destinatário e cidade devem ser preservados'; END IF;
 IF jsonb_typeof(_dados)<>'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(_dados) k WHERE NOT k=ANY(fields)) OR NOT _dados ?& fields THEN RAISE EXCEPTION 'Campos de edição inválidos'; END IF;
 changed:=jsonb_populate_record(n,_dados);
 IF nullif(btrim(changed.numero),'') IS NULL OR changed.numero!~'^[0-9]+$' OR nullif(btrim(changed.fornecedor),'') IS NULL OR nullif(btrim(changed.cliente),'') IS NULL OR nullif(btrim(changed.cidade),'') IS NULL OR changed.uf!~'^[A-Z]{2}$' OR changed.peso IS NULL OR changed.peso<0 OR changed.valor IS NULL OR changed.valor<0 OR changed.volumes IS NULL OR changed.volumes<0 OR changed.volumes<>trunc(changed.volumes) THEN RAISE EXCEPTION 'Confira os dados obrigatórios da nota'; END IF;
 IF n.grupo_importacao IS NOT NULL AND (changed.cnpj_destinatario IS DISTINCT FROM n.cnpj_destinatario OR changed.cliente IS DISTINCT FROM n.cliente OR changed.cidade IS DISTINCT FROM n.cidade OR changed.uf IS DISTINCT FROM n.uf OR changed.cnpj_emissor IS DISTINCT FROM n.cnpj_emissor OR changed.fornecedor IS DISTINCT FROM n.fornecedor OR changed.data_emissao IS DISTINCT FROM n.data_emissao) THEN RAISE EXCEPTION 'Desagrupe a nota antes de mudar fornecedor, destinatário, cidade ou emissão'; END IF;
 IF EXISTS(SELECT 1 FROM notas_fiscais x WHERE x.id<>_nota AND ltrim(x.numero,'0')=ltrim(changed.numero,'0') AND coalesce(x.serie,'')=coalesce(changed.serie,'') AND ((nullif(changed.cnpj_emissor,'') IS NOT NULL AND regexp_replace(coalesce(x.cnpj_emissor,''),'[^0-9]','','g')=changed.cnpj_emissor) OR (nullif(changed.cnpj_emissor,'') IS NULL AND lower(btrim(x.fornecedor))=lower(btrim(changed.fornecedor))))) THEN RAISE EXCEPTION 'Esta NF já está cadastrada para o mesmo fornecedor e série'; END IF;
 PERFORM set_config('request.jwt.claim.sub',_autor::text,true);
 UPDATE notas_fiscais SET numero=changed.numero,serie=changed.serie,data_emissao=changed.data_emissao,chave_nfe=changed.chave_nfe,fornecedor=changed.fornecedor,cnpj_emissor=changed.cnpj_emissor,cliente=changed.cliente,cnpj_destinatario=changed.cnpj_destinatario,cidade=changed.cidade,uf=changed.uf,regiao=changed.regiao,peso=changed.peso,volumes=changed.volumes,valor=changed.valor,observacoes=changed.observacoes WHERE id=_nota;
 FOR r IN SELECT unnest(ids) AS id LOOP PERFORM private.prepare_freight(r.id,'Correção auditada de nota na carga de entrada'); END LOOP;
 SELECT * INTO changed FROM notas_fiscais WHERE id=_nota;
 INSERT INTO nota_edicao_versoes(nota_id,carga_entrada_id,anterior,atual,motivo,autor) VALUES(_nota,_carga,to_jsonb(n),to_jsonb(changed),btrim(_motivo),_autor) RETURNING id INTO v_id;
 INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('nota',_nota,'edicao_nota_entrada',jsonb_build_object('versao',v_id,'motivo',btrim(_motivo),'anterior',to_jsonb(n),'atual',to_jsonb(changed))::text,_autor),('carga_entrada',_carga,'edicao_nota_entrada',format('NF %s → %s corrigida. Motivo: %s. Versão: %s',n.numero,changed.numero,btrim(_motivo),v_id),_autor);
 RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.editar_nota_entrada_servidor(uuid,uuid,uuid,timestamptz,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.editar_nota_entrada_servidor(uuid,uuid,uuid,timestamptz,jsonb,text) TO service_role;