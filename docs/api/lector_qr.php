<?php
function codigoDeEtiqueta($codigo){
// Las etiquetas pueden contener el ID directamente o el enlace de una ficha de ejemplar.
if(preg_match('~^https?://~i',$codigo)){
 $url=parse_url($codigo);$query=[];parse_str($url['query']??'',$query);
 $query=array_change_key_case($query,CASE_LOWER);
 $extraido=$query['id']??$query['ejemplar_id']??$query['unidad']??$query['codigo']??$query['qr']??null;
 if(!is_string($extraido)||$extraido==='')responder(['error'=>'El enlace QR no identifica un ejemplar. Vinculá su código en Herramientas → Ejemplares / QR'],400);
 $codigo=trim($extraido);
}
if(strlen($codigo)>160)responder(['error'=>'Código QR no reconocido'],400);
return $codigo;
}

function ejemplarPorQR($codigo){
$filas=consulta("SELECT e.*,o.nombre,
 EXISTS(SELECT 1 FROM detalle_prestamo d WHERE d.detalle_objeto_id=e.id AND d.fecha_devolucion IS NULL) AS prestado
 FROM detalle_objeto e JOIN objetos o ON o.id=e.objeto_id
 WHERE o.activo=1 AND o.modo_control='individual' AND
 (e.id=? OR (e.qr=? AND UPPER(TRIM(e.qr)) NOT IN ('SI','SÍ','NO','FALTO','FALTÓ'))) LIMIT 2",[$codigo,$codigo])->fetchAll();
if(count($filas)>1)responder(['error'=>'Código asociado a más de un ejemplar. Corregir la vinculación QR'],409);
return $filas[0]??null;
}
