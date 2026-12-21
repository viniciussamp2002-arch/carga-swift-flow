CREATE TABLE public.canhoto_foto_versoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 comprovante_id uuid NOT NULL REFERENCES public.comprovantes(id),
 versao integer NOT NULL CHECK (versao>0),
 storage_path text NOT NULL UNIQUE,
 motivo text NOT NULL CHECK (length(trim(motivo))>=3),
 autor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(comprovante_id,versao)
);
CREATE INDEX canhoto_foto_versoes_autor_idx ON public.canhoto_foto_versoes(autor_id);
GRANT SELECT ON public.canhoto_foto_versoes TO authenticated;
GRANT ALL ON public.canhoto_foto_versoes TO service_role;
ALTER TABLE public.canhoto_foto_versoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY canhoto_foto_versoes_office ON public.canhoto_foto_versoes FOR SELECT TO authenticated USING(private.can_write(auth.uid()) AND private.active_user(auth.uid()));
CREATE FUNCTION public.atualizar_foto_canhoto(_id uuid,_path text,_anterior text,_motivo text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c public.comprovantes; atual text; v integer; novo uuid; mime text; tamanho bigint;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_write(auth.uid()) OR NOT private.active_user(auth.uid()) THEN RAISE EXCEPTION 'Somente o escritório pode atualizar a foto'; END IF;
 SELECT * INTO c FROM public.comprovantes WHERE id=_id FOR UPDATE;
 IF c.id IS NULL OR c.status<>'aprovado' OR c.tipo_documento<>'canhoto' OR c.nota_id IS NULL THEN RAISE EXCEPTION 'Canhoto aprovado não encontrado'; END IF;
 SELECT storage_path,versao INTO atual,v FROM public.canhoto_foto_versoes WHERE comprovante_id=_id ORDER BY versao DESC LIMIT 1;
 atual:=coalesce(atual,c.storage_path); v:=coalesce(v,0);
 IF atual IS DISTINCT FROM _anterior THEN RAISE EXCEPTION 'A foto foi atualizada por outra pessoa. Recarregue e confira antes de salvar'; END IF;
 IF _path IS NULL OR _path=atual OR split_part(_path,'/',1)<>'escritorio' OR split_part(_path,'/',2)<>auth.uid()::text THEN RAISE EXCEPTION 'Envie uma nova foto pelo escritório'; END IF;
 SELECT metadata->>'mimetype',(metadata->>'size')::bigint INTO mime,tamanho FROM storage.objects WHERE bucket_id='comprovantes' AND name=_path;
 IF mime IS NULL OR mime NOT IN ('image/jpeg','image/png','image/webp','image/heic','image/heif') OR tamanho IS NULL OR tamanho>15728640 OR tamanho<=0 THEN RAISE EXCEPTION 'Envie uma foto de até 15 MB'; END IF;
 IF length(trim(coalesce(_motivo,'')))<3 THEN RAISE EXCEPTION 'Informe o motivo da atualização'; END IF;
 INSERT INTO public.canhoto_foto_versoes(comprovante_id,versao,storage_path,motivo,autor_id) VALUES(_id,v+1,_path,trim(_motivo),auth.uid()) RETURNING id INTO novo;
 RETURN novo;
END $$;
REVOKE ALL ON FUNCTION public.atualizar_foto_canhoto(uuid,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.atualizar_foto_canhoto(uuid,text,text,text) TO authenticated;
COMMENT ON TABLE public.canhoto_foto_versoes IS 'Append-only photo replacements; original proof identity, approval, delivery and financial links remain unchanged.';