BEGIN;
CREATE OR REPLACE FUNCTION public.portal2027_completar_mis_datos(
  p_correo text, p_telefono text, p_acudiente text, p_telefono_acudiente text, p_direccion text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_correo text := lower(btrim(coalesce(p_correo,'')));
        v_telefono text := btrim(coalesce(p_telefono,''));
BEGIN
  IF auth.uid() IS NULL OR NOT public.portal2027_tiene_rol('estudiante') THEN
    RAISE EXCEPTION 'Debe entrar con una cuenta activa de estudiante.';
  END IF;
  IF length(coalesce(p_correo,''))>254 OR length(coalesce(p_telefono,''))>100
    OR length(coalesce(p_acudiente,''))>150 OR length(coalesce(p_telefono_acudiente,''))>200
    OR length(coalesce(p_direccion,''))>500 THEN
    RAISE EXCEPTION 'Uno de los datos supera el tamaño permitido.';
  END IF;
  IF v_correo='' OR v_correo !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Es obligatorio escribir un correo electrónico válido.';
  END IF;
  IF v_telefono='' THEN
    RAISE EXCEPTION 'Es obligatorio escribir el teléfono del estudiante.';
  END IF;
  IF nullif(btrim(coalesce(p_acudiente,'')),'') IS NULL OR nullif(btrim(coalesce(p_telefono_acudiente,'')),'') IS NULL THEN
    RAISE EXCEPTION 'Complete el nombre y teléfono de su acudiente.';
  END IF;
  UPDATE public.portal2027_estudiantes SET
    correo_estudiante=v_correo, telefono_estudiante=v_telefono,
    nombre_acudiente=btrim(p_acudiente), telefono_acudiente=btrim(p_telefono_acudiente),
    direccion=nullif(btrim(p_direccion),'')
  WHERE usuario_id=auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Su cuenta no tiene una ficha de estudiante vinculada.'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.portal2027_completar_mis_datos(text,text,text,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.portal2027_completar_mis_datos(text,text,text,text,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
