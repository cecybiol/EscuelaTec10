<?php
require __DIR__.'/comun.php';metodo(['GET']);exigirPermiso('prestamos.crear');
require_once __DIR__.'/lector_qr.php';
$codigo=codigoDeEtiqueta(texto($_GET,'codigo',2048));
$e=ejemplarPorQR($codigo);
if(!$e){
 if(consulta('SELECT id FROM objetos WHERE id=? AND activo=1',[$codigo])->fetch())responder(['error'=>'Este QR identifica el catálogo. Escaneá el QR de la unidad física que se presta'],409);
 responder(['error'=>'No se encontró un ejemplar con ese QR. Verificá su ID o vinculá la etiqueta en Herramientas → Ejemplares / QR'],404);
}

if((int)$e['prestado']===1)responder(['error'=>'El ejemplar '.$e['id'].' ya está prestado. Registrar su devolución antes de volver a entregarlo'],409);
if($e['estado']!=='disponible')responder(['error'=>'El ejemplar '.$e['id'].' está '.$e['estado'].'. Debe revisarse y estar disponible antes del préstamo'],409);
responder(['ejemplar'=>['id'=>$e['id'],'objeto_id'=>$e['objeto_id'],'nombre'=>$e['nombre'],'ubicacion'=>$e['ubicacion'],'numero_serie'=>$e['numero_serie']]]);
