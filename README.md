# Inventario con Foto

Aplicación web instalable que cuenta objetos en fotos. Reconoce 679 tipos de objeto, cuenta objetos iguales a partir de uno rodeado con el dedo, identifica 10.000 especies de animales y plantas y estima velocidades. Todo se procesa en el propio dispositivo: las fotos y el inventario no se envían a ningún sitio.

**Abrirla: https://hocombe.github.io/inventario-foto/**

- **Android (Chrome):** menú ⋮ > «Instalar aplicación».
- **iPhone (Safari):** Compartir > «Añadir a pantalla de inicio».

Permite corregir el recuento, guardar fichas con marca, modelo y precio, leer códigos, comparar recuentos, exportar a Excel y hacer copias de seguridad. El reconocimiento es una propuesta: hay que revisarlo siempre.

- `app/`: la aplicación, sin compilación.
- `herramientas/`: vocabulario y programas para exportar, reducir y medir el modelo YOLOE-26. En `herramientas/entrenamiento/`, los programas con los que se han reentrenado los pesos con LVIS, COCO y Open Images. `nuevas.txt` es la lista de clases con sus equivalencias. Los que empiezan por `contador` entrenan y miden el contador de iguales; los que empiezan por `esp_` preparan el identificador de especies.
- `servidor.py` y `ABRIR INVENTARIO.vbs`: uso local en Windows.

Aplicación creada por Jose Ferreirós Ferro. Licencia [AGPL-3.0](LICENSE); componentes de terceros en [LICENCIAS.txt](app/LICENCIAS.txt).
