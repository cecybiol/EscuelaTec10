<?php
require __DIR__.'/comun.php';metodo(['GET']);exigirPermiso('prestamos.crear');
require_once __DIR__.'/lector_qr.php';
$codigo=codigoDeEtiqueta(texto($_GET,'codigo',2048));
$e=ejemplarPorQR($codigo);
if(!$e){
 $ficha=consulta('SELECT id,nombre,modo_control FROM objetos WHERE id=? AND activo=1',[$codigo])->fetch();
 if(!$ficha)responder(['error'=>'Código sin coincidencia en el inventario activo: '.$codigo],404);
 if($ficha['modo_control']==='cantidad')responder(['error'=>$ficha['nombre'].' se controla por cantidad. Registrá su entrega en Insumos → Ingreso / egreso.'],409);
 $unidades=consulta("SELECT id FROM detalle_objeto WHERE objeto_id=? AND estado<>'baja' ORDER BY id LIMIT 2",[$ficha['id']])->fetchAll();
 if(!$unidades)responder(['error'=>$ficha['nombre'].' no tiene ejemplares activos. Revisá la ficha en Herramientas.'],409);
 if(count($unidades)>1)responder(['error'=>$ficha['nombre'].' tiene varios ejemplares activos. Seleccioná el ID de la unidad física o escaneá su etiqueta individual.'],409);
 $e=ejemplarPorQR($unidades[0]['id']);
 if(!$e)responder(['error'=>'Cambió el inventario. Actualizá la lista y volvé a escanear.'],409);
}

if((int)$e['prestado']===1)responder(['error'=>'El ejemplar '.$e['id'].' ya está prestado. Registrar su devolución antes de volver a entregarlo'],409);
if($e['estado']!=='disponible')responder(['error'=>'El ejemplar '.$e['id'].' está '.$e['estado'].'. Debe revisarse y estar disponible antes del préstamo'],409);
responder(['ejemplar'=>['id'=>$e['id'],'objeto_id'=>$e['objeto_id'],'nombre'=>$e['nombre'],'ubicacion'=>$e['ubicacion'],'numero_serie'=>$e['numero_serie']]]);
