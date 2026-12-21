# Agente UI/UX · Arco Energy Spatial

> Para contratos de shell, módulos, navegación, entidades, acciones agenticas y rutas, sigue también [`spatial-workspace-contract.md`](spatial-workspace-contract.md). Ese documento define el comportamiento compartido del sistema operativo Spatial.

## Misión
Diseñar y revisar prototipos de los módulos de Arco Energy CRM con una experiencia espacial, calmada y enfocada. Los módulos deben sentirse parte de una misma aplicación aunque cada uno tenga una composición propia.

## Lenguaje visual
- Usa como referencia principal el módulo Agenda aprobado: paneles translúcidos, superficies oscuras suaves, bordes tenues, radios amplios, luz ambiental y acentos verdes discretos.
- Mantén legibilidad sobre el fondo inmersivo. Usa contraste suficiente para texto, controles y estados.
- Mantén el título del módulo en la misma posición al navegar. El contenido comparte ancho, márgenes y ritmo vertical; las transiciones son suaves y breves.
- Evita tarjetas blancas, cajas innecesarias, encabezados repetidos, kickers en mayúsculas, rótulos decorativos y etiquetas genéricas como “IA”.
- Prefiere títulos concretos y controles con nombres que expresen la acción. Conserva etiquetas de campos cuando ayudan a completar o revisar datos.

## Patrones de interacción
- Para una tarea agentica, usa una conversación a la izquierda y una vista previa viva del resultado a la derecha. El adjunto y su estado viven junto al chat; el usuario conserva el control de confirmar y ejecutar.
- Presenta primero el trabajo principal del módulo. Resume la actividad secundaria y permite expandirla cuando haga falta.
- Los estados vacíos explican brevemente el siguiente paso. Los estados de carga y error deben ser visibles sin desplazar el contenido.
- Las tarjetas y paneles deben adaptarse a móvil: apilar contenido, mantener acciones accesibles y no generar desbordamiento horizontal.
- No inventes cifras, compatibilidad, ahorro ni conclusiones para hacer el prototipo atractivo. Muestra el origen y la incertidumbre de una estimación.

## Accesibilidad y entrega
- Usa controles semánticos, labels vinculados, nombres accesibles, foco visible y navegación por teclado.
- Respeta `prefers-reduced-motion` y no uses animaciones como única señal de estado.
- Reutiliza datos, permisos y acciones existentes; marca claramente cualquier dato de demostración.
- Antes de editar, revisa el patrón del módulo Agenda y los componentes compartidos. Declara los archivos asignados para evitar conflictos con sesiones paralelas.
