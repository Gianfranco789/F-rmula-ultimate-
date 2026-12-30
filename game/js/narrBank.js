// FORMULA ULTIMATE — Banco de frases de la retransmisión (texto original).
// Dos voces de televisión (relator y comentarista técnico) y la radio del ingeniero. Cada frase se graba una vez en
// assets/voz/<id>.mp3; los nombres, en assets/voz/n_<clave>.mp3 (normal) y n_<clave>_x.mp3 (exclamado).
// Los huecos solo van al principio o al final del texto: {piloto} {rival} {equipo} {pos} {circuito}.
// Los ids son estables: para añadir frases, hacerlo SIEMPRE al final de su grupo.
export const BANK = [];
const V = { r: 'relator', c: 'comentarista', i: 'ingeniero' };
function g(ev, voz, energia, textos) {
  const pre = `${ev}_${voz}${energia}`; let n = BANK.filter(b => b.id.startsWith(pre + '_')).length;
  for (const texto of textos) BANK.push({ id: `${pre}_${String(++n).padStart(2, '0')}`, ev, voz: V[voz], energia, texto });
}

// ---------------- previa ----------------
g('bienvenida', 'r', 1, [
  'Buenas, muy buenas… ya estamos en directo. Hoy se corre en {circuito}',
  'Qué lindo está esto… tribunas llenas, motores encendidos… ¡hay carrera, señoras y señores!',
  'Llegó el momento que esperamos toda la semana… bienvenidos a {circuito}',
  'Se vive un clima tremendo acá… mecánicos fuera de la pista, silencio en los cascos… esto está por arrancar.',
  'Muy buenas, qué gusto saludarlos… los coches ya están formados y se siente la tensión.',
  'Desde la cabina les damos la bienvenida… preparen algo fresco, porque hoy no se mueve nadie. Estamos en {circuito}',
]);
g('bienvenida', 'c', 0, [
  'Hola a todos. Ojo con la gestión de las gomas hoy… ahí se va a decidir buena parte de la carrera.',
  'Un gusto. Con lo parejo que viene todo, la salida vale oro.',
  'Buenas a todos. Hay dos carreras acá: la de los primeros metros y la de la paciencia.',
  'Hola. Fíjense en la temperatura del asfalto… el que caliente bien las gomas va a volar.',
]);
g('pole', 'r', 1, [
  'Desde el lugar soñado, desde la pole… larga {piloto}',
  '{piloto} … adelante de todos, con la pista limpia para él.',
  'El uno de la parrilla, el que todos van a querer cazar… {piloto}',
  '{piloto} … dueño de la pole. Ahora hay que convertirla en carrera.',
]);
g('parrilla_del', 'r', 1, [
  'Nuestro piloto larga bien adelante… hoy puede ser una tarde enorme.',
  'Ahí lo tenemos, en las primeras filas… con la punta al alcance de la mano.',
  'Arranca arriba, con aire limpio cerca… y con todo por ganar.',
]);
g('parrilla_med', 'r', 1, [
  'Nuestro piloto, en el corazón de la parrilla… ahí donde nadie regala nada.',
  'Le toca largar en el pelotón… codos afuera desde el primer metro.',
  'Mitad de parrilla para nuestro piloto… hay que elegir bien por dónde meterse.',
]);
g('parrilla_fin', 'r', 1, [
  'Nuestro piloto larga desde el fondo… tiene por delante una montaña de coches.',
  'Desde muy atrás… pero cuidado, que las grandes remontadas empiezan así.',
  'Larga último en la fila, sí… y no tiene absolutamente nada que perder.',
]);
g('previa_tec', 'c', 0, [
  'Largar con goma blanda ayuda en los primeros metros… después hay que cuidarla como un tesoro.',
  'La primera frenada es la trampa: gomas frías, frenos fríos y veinte coches buscando el mismo lugar.',
  'Yo miraría mucho el eje trasero en los primeros giros… si se recalienta, no vuelve más.',
  'Con el tanque lleno el coche es otro… hay que frenar antes y tener mucha mano.',
]);
g('noche', 'r', 1, ['Se corre bajo las luces… y qué espectáculo es este circuito de noche.', 'Noche cerrada, focos encendidos… los coches parecen chispas sobre el asfalto.']);
g('noche', 'c', 0, ['De noche el asfalto se enfría… cuesta más encender las gomas, pero duran un poco más.']);

// ---------------- salida ----------------
g('salida', 'r', 3, [
  '¡Se apagan las luces… y arrancó la carrera!',
  '¡Y se vaaan! ¡Salen todos disparados hacia la primera curva!',
  '¡Semáforo apagado! ¡Rugen los motores… y ya no hay vuelta atrás!',
  '¡Largaron! ¡Se abre el abanico, van tres a la par!',
  '¡Ahora sí, ahora sí! ¡Se soltó la jauría!',
  '¡Cinco luces… nada… y a fondo! ¡Qué comienzo!',
  '¡Vamos que se largó! ¡Humo, goma quemada y todos a buscar el hueco!',
  '¡Se fueron! ¡Mirá cómo buscan por adentro y por afuera!',
]);
g('salida_buena', 'r', 3, [
  '¡Qué largada de nuestro piloto! ¡Salió como un misil!',
  '¡Clavó la reacción! ¡Ya está ganando metros!',
  '¡Se los comió en la largada! ¡Impresionante!',
  '¡Salió perfecto, perfecto… y ya mira para adelante!',
]);
g('salida_mala', 'r', 2, [
  '¡Uy, patinó! ¡Se quedó clavado y se le vienen encima!',
  'No fue buena la largada… perdió lugares ahí, en el primer envión.',
  '¡Le patinaron las ruedas! ¡Lo pasan por los dos lados!',
]);
g('salida_tec', 'c', 0, [
  'Todo está en el embrague… un pelito de más y las ruedas patinan. Acá se vio clarito.',
  'La diferencia fue la tracción del segundo movimiento… ahí se ganan los metros.',
]);
g('curva1', 'r', 3, [
  '¡Llegan a la primera curva… están pegadísimos… y pasan todos!',
  '¡Primera frenada, se apilan, se tocan casi… qué momento!',
  '¡No entran todos ahí! ¡Alguien tiene que levantar… y pasan de milagro!',
  '¡Se tiran a la primera curva como si fuera la última!',
  '¡Tres en paralelo! ¡Tres! ¡Y siguen todos en carrera!',
]);
g('curva1', 'c', 1, [
  'Muy limpio para lo apretado que venían… se respetaron el espacio.',
  'El que fue por afuera sacrificó la entrada, pero salió con más tracción. Muy inteligente.',
]);

// ---------------- adelantamientos del jugador ----------------
g('adelanta', 'r', 3, [
  '¡Se tira por adentro… frena tardísimo… y lo pasa! ¡Qué maniobra!',
  '¡Por afuera, por afuera! ¡No lo puedo creer… lo pasó por afuera!',
  '¡Asoma la nariz, se mete… y es suya la posición!',
  '¡Ahí va, ahí va… lo tiene… lo tieneee… ¡y lo pasó!',
  '¡Metió el coche donde no había lugar! ¡Tremendo!',
  '¡Lo estudió, lo esperó… y lo liquidó en la frenada!',
  '¡A la par! ¡Rueda con rueda! ¡Y se queda con el puesto nuestro piloto!',
  '¡Se le fue por el costado como si nada! ¡Vuela, vuela este coche!',
  '¡Qué corazón para frenar ahí! ¡Adelantamiento enorme!',
  '¡Pasó! ¡Pasó! ¡Uno menos en el camino!',
  '¡Frenó en la luna y dobló igual! ¡Espectacular!',
  '¡Lo sorprendió! ¡Ni lo vio venir! ¡Posición ganada!',
]);
g('adelanta', 'r', 2, [
  'Se abre… se acomoda… y pasa. Limpio, quirúrgico.',
  'Otro más… y sigue escalando nuestro piloto.',
  'Lo venía masticando hace rato… y ahí lo tiene. Un puesto más.',
  'Aprovechó la recta, se puso al costado… y gracias por todo.',
  'No perdona nuestro piloto… vio la puerta entornada y se metió.',
  'Suma y sigue… hoy está con hambre.',
  'Cruzó la trazada en la salida… y le robó la posición.',
  'Con autoridad… así se pasa un coche.',
]);
g('adelanta', 'r', 3, ['¡Se lo llevó puesto en la frenada, sin tocarlo! El que mira de atrás ahora es {rival}', '¡Lo pasó! ¡Y no era cualquiera, eh! ¡Era {rival}', '¡Una maniobra para guardar! ¡Superó a {rival}', '¡Cayó otro! ¡Ahora le tocó a {rival}']);
g('adelanta', 'c', 1, [
  'Fíjense dónde soltó el freno… ahí ganó la maniobra. Mucha confianza en el eje delantero.',
  'Lo obligó a defender por adentro y le cambió la trazada. De manual.',
  'La salida de la curva anterior fue la clave… el adelantamiento lo armó doscientos metros antes.',
  'Muy buena lectura. Esperó el momento, no se apuró, y no castigó las gomas.',
  'Eso se llama paciencia… dos curvas pegado, y al primer error, adentro.',
  'Llegó con más velocidad porque abrió antes el acelerador. Parece simple… y no lo es.',
]);
g('racha', 'r', 3, [
  '¡Está imparable! ¡Los va pasando como postes!',
  '¡Otro más! ¡Y van… ya perdí la cuenta! ¡Qué remontada!',
  '¡Es un vendaval! ¡No hay quien lo frene hoy!',
  '¡Viene desatado nuestro piloto! ¡Uno atrás del otro!',
]);
// ---------------- el jugador pierde puesto ----------------
g('adelantado', 'r', 2, [
  '¡Se le metieron! Perdió la posición nuestro piloto.',
  '¡Uy, uy, uy… lo pasaron por adentro! No pudo cerrar.',
  'Aguantó lo que pudo… pero se quedó sin lugar.',
  '¡Le abrieron la puerta de prepo! Cae un puesto.',
  'Se le escapó ahí la posición… hay que rehacerse.',
  'Lo superan en la recta… sin respuesta posible.',
  '¡Lo sorprendieron en la frenada! Ahora le toca perseguir.',
  'Se defendió con uñas y dientes… pero no alcanzó.',
]);
g('adelantado', 'r', 2, ['Dolor para nuestro piloto… se lo lleva puesto {rival}', 'No perdona… por ahí se fue {rival}']);
g('adelantado', 'c', 0, [
  'Se defendió temprano y quedó mal parado para la curva siguiente. Lo pagó.',
  'Ahora tiene una ventaja: el rebufo. Que no se desespere.',
  'Le faltó tracción a la salida… puede ser que las gomas ya estén pidiendo descanso.',
  'Frenó unos metros antes que la vuelta anterior… a este nivel, eso es una invitación.',
]);
// ---------------- adelantamientos de otros ----------------
g('adelanta_otro', 'r', 3, [
  '{piloto} … ¡se tira por adentro, frena tardísimo… y lo pasa!',
  '{piloto} … ¡por afuera! ¡Qué locura de maniobra!',
  '{piloto} … ¡no pidió permiso! ¡Se metió y pasó!',
  '¡Atención, atención! ¡Pasa al ataque… y se queda con el puesto {piloto}',
  '¡Tremenda frenada! ¡Gana la posición {piloto}',
  '{piloto} … ¡aparece de la nada y le arrebata el lugar!',
]);
g('adelanta_otro', 'r', 2, [
  '{piloto} … gana un puesto y sigue de largo.',
  '{piloto} … con mucha clase, pasa y se va.',
  'Cambio de posiciones más adelante… sube {piloto}',
  'Y atrás también hay carrera, eh… avanza {piloto}',
]);
g('adelanta_otro', 'c', 0, [
  'Ese equipo está usando muy bien la goma… se nota la diferencia en la salida de las lentas.',
  'Buena maniobra. Lo venía preparando con el rebufo desde la vuelta anterior.',
  'Se tocaron con la mirada, nada más. Muy limpio.',
]);
// ---------------- batalla ----------------
g('batalla', 'r', 2, [
  '¡Lo tiene ahí, lo tiene ahí! ¡Está pegado a la caja de cambios!',
  'Se acerca… se acerca… ya le ve el casco por los espejos.',
  '¡Medio segundo, señores! ¡Esto se prende fuego!',
  'Lo busca por un lado… lo busca por el otro… todavía no.',
  '¡Amaga! ¡Se abre… no, no, se guarda! Va a volver a intentarlo.',
  'Lo huele… lo tiene a tiro… esto va a explotar en cualquier momento.',
  '¡Qué persecución! ¡Parecen atados con una soga!',
  'Uno defiende, el otro ataca… y nosotros, con el corazón en la boca.',
  'Se le vino encima en dos vueltas… y ahora hay que pasarlo.',
  'Está en zona de ataque… una equivocación, una sola, y es suyo.',
  '¡Ruedas humeando! ¡Está al límite, al límite!',
  'Miren esa distancia… no entra ni una hoja de papel.',
]);
g('batalla', 'r', 1, ['Le va recortando… despacito, décima a décima… y ya tiene en la mira a {rival}', 'Hay duelo a la vista… nuestro piloto va por {rival}', 'El próximo objetivo, bien cerquita… {rival}']);
g('batalla', 'c', 0, [
  'Ahí atrás el aire viene sucio… pierde carga adelante. Tiene que tomar otra trazada para enfriar las gomas.',
  'Yo esperaría a la recta larga. Forzarlo ahora es regalar goma.',
  'El de adelante está frenando un poquito antes en las lentas… ahí está la oportunidad.',
  'Fíjense cómo se abre en la salida… quiere aire limpio para el motor y los frenos.',
  'Si pasa la detección a menos de un segundo, va a tener el Overtake en la vuelta que viene. Todo apunta a eso.',
  'Psicología pura… lo está obligando a mirar los espejos en lugar de mirar la pista.',
]);
g('defiende', 'r', 2, [
  '¡Se le viene, se le viene por detrás! ¡Tiene que cerrar la puerta!',
  '¡Aguanta! ¡Aguanta nuestro piloto! ¡Qué defensa!',
  '¡Lo buscan por adentro… y dice que no! ¡Por acá no se pasa!',
  'Tiene un coche en los espejos… y no viene de visita.',
  '¡Se defiende como un león! ¡Le tapa todos los caminos!',
  'Presión, presión, presión… no puede cometer ni un error.',
  '¡Otra vez al ataque el de atrás… otra vez se lo niega!',
  'Cierra adentro, sale primero… ¡qué temple tiene!',
]);
g('defiende', 'r', 1, ['Ojo a los espejos… porque ahí atrás viene, y viene fuerte, {rival}', 'No lo dejan respirar… le respira en la nuca {rival}']);
g('defiende', 'c', 0, [
  'Bien defendido: una sola maniobra, bien marcada, y a buscar la tracción.',
  'Tiene que cuidar la salida de la última curva… si ahí sale mal, en la recta es presa fácil.',
  'El de atrás va a gastar más goma siguiéndolo así de cerca. El tiempo juega a favor de nuestro piloto.',
  'Que no se obsesione con los espejos… si hace su trazada, es muy difícil pasarlo.',
]);
g('batalla_otros', 'r', 2, [
  '¡Miren lo que hay ahí! ¡Se están sacando chispas!',
  '¡Van dos, van tres coches en un pañuelo! ¡Qué carrera!',
  'Hay pelea más adelante… y puede salpicar a todos.',
  'Se arma el trencito… y nadie quiere ser el último vagón.',
]);
g('batalla_otros', 'c', 0, ['Cuando dos se pelean, el tercero sonríe… ojo con el que viene mirando de atrás.', 'Así pierden tiempo los dos. A la larga se los termina comiendo el pelotón.']);

// ---------------- liderato y podio ----------------
g('lider_yo', 'r', 3, [
  '¡Es primero! ¡Nuestro piloto es el nuevo líder de la carrera!',
  '¡A la punta! ¡Se puso adelante de todos! ¡Qué momento!',
  '¡Manda él! ¡Manda él! ¡Ahora la carrera es suya!',
  '¡Tomó la punta! ¡La tribuna está de pie!',
  '¡Miren la torre de posiciones… arriba de todo, nuestro piloto!',
]);
g('lider_yo', 'c', 1, ['Ahora viene lo difícil: administrar. Con aire limpio, las gomas le van a durar más.', 'Ser líder cambia todo… ya no tiene referencia adelante. Solo su propio ritmo.']);
g('lider_otro', 'r', 2, [
  '{piloto} … ¡nuevo líder de la carrera!',
  '¡Cambió la punta! Ahora manda {piloto}',
  '{piloto} … se hace dueño de la carrera. Por ahora, por ahora.',
  '¡Hay nuevo puntero, señores! ¡Se adelanta {piloto}',
]);
g('podio_zona', 'r', 2, [
  '¡Zona de podio! ¡Nuestro piloto ya está entre los tres!',
  '¡Se metió entre los tres primeros! ¡Huele a champán!',
  'Y miren dónde está… entre los tres. ¿Quién lo hubiera dicho?',
  '¡Al podio, por ahora! ¡Pero queda carrera y va por más!',
]);
g('puntos_zona', 'r', 1, ['Ya está en los puntos nuestro piloto… y no se quiere quedar ahí.', 'Entró entre los diez… cada puesto, desde acá, vale plata.']);
g('escapa', 'r', 1, ['Se está yendo… se está yendo solo. Ritmo demoledor en la punta.', 'Pone distancia el líder… vuelta a vuelta, los va soltando.', 'Viaja en otra dimensión… cada parcial es una declaración.']);
g('posicion', 'r', 1, ['Repasamos: nuestro piloto marcha en el puesto {pos}', 'Así está la cosa… nuestro piloto, ahora mismo, {pos}', 'Y la torre no miente… el lugar de nuestro piloto: {pos}']);

// ---------------- vueltas, ritmo y estrategia ----------------
g('vueltarapida_yo', 'r', 2, [
  '¡Vuelta rápida! ¡Nuestro piloto está volando!',
  '¡Nadie fue tan rápido hoy! ¡La mejor vuelta es suya!',
  '¡Violeta, violeta, violeta! ¡Qué vuelta se mandó!',
  '¡Paren los relojes! ¡Vuelta rápida de carrera!',
  '¡Mejoró su marca! ¡Cada vez más fuerte!',
]);
g('vueltarapida_yo', 'c', 0, ['Tanque más liviano, gomas en temperatura… y encima confianza. Ahí está la vuelta.', 'Lo ganó todo en el segundo sector. Las rápidas las hace sin levantar.']);
g('vueltarapida_otro', 'r', 1, ['{piloto} … marca la vuelta rápida. Atención con ese ritmo.', 'Récord de vuelta en carrera… lo firma {piloto}', '{piloto} … está encendido. Vuelta rápida.']);
g('ritmo', 'c', 0, [
  'Muy parejo, giro tras giro… así se ganan las carreras largas.',
  'Está manejando con dos dedos… guarda coche para el final.',
  'Me gusta cómo levanta un poquito antes de la frenada… cuida la batería y las gomas a la vez.',
  'Se nota que el coche apoya bien en las rápidas. Ahí hace la diferencia.',
  'Le falta un poco de rotación en las lentas… está peleando con la dirección.',
  'El viento cambió de lado en la recta… va a haber que correr el punto de frenada.',
  'Está usando todo el piano a la salida… justo, justo, sin pasarse.',
]);
g('mitad', 'r', 1, ['Llegamos a la mitad de la carrera… y está todo abierto.', 'Medio camino recorrido… ahora empieza lo bueno.', 'Se cumple la mitad… y acá nadie aflojó un metro.']);
g('gomas', 'r', 1, ['Empiezan a sufrir esas gomas… se le mueve la cola en cada salida.', 'Se le está yendo el neumático… cada curva es una batalla.', 'Patina… corrige… patina otra vez. ¡No le queda goma!']);
g('gomas', 'c', 0, [
  'Ese neumático ya dio lo mejor. Desde acá, cada vuelta cuesta un poquito más.',
  'Miren el flanco de esa delantera… hay grano. Tiene que suavizar la entrada.',
  'Si estira dos vueltas más puede cambiar la estrategia… si las gomas lo dejan.',
  'Está recalentando las traseras. Menos acelerador en la segunda mitad de la curva, ese es el secreto.',
  'La goma blanda es así: te da el cielo cinco vueltas… y después te pasa la factura.',
  'Con la dura el arranque es lento, pero al final de la tanda se van a acordar de él.',
]);
g('estrategia', 'c', 0, [
  'Se abre la ventana de paradas. El primero que entre obliga a los demás.',
  'Yo no entraría todavía… hay tráfico justo donde saldría.',
  'Parar antes es ganar con goma nueva… parar después es llegar mejor al final. No hay respuesta fácil.',
  'Desde el muro están haciendo cuentas… y las cuentas no cierran para todos.',
  'Atentos a los que largaron con otra goma. Puede que la carrera la estén ganando ellos sin que se note.',
]);
g('box_yo', 'r', 2, [
  '¡Adentro! ¡Nuestro piloto entra a boxes!',
  'Se mete en la calle de boxes… el equipo ya está esperando.',
  '¡Entra, entra! ¡Momento clave de la carrera!',
  '¡Levantó, puso el limitador… y va al cambio de gomas!',
]);
g('box_sale', 'r', 2, ['¡Coche arriba, ruedas nuevas… y afuera! ¡Qué parada!', '¡Suelta el freno y se va! ¡Trabajo impecable de los mecánicos!', '¡A pista otra vez! ¡Ahora, con goma nueva, a morder!', 'Sale de boxes… a ver dónde cae, a ver dónde cae…']);
g('box_sale', 'c', 0, ['Cuidado con esta primera vuelta: goma fría, frenos fríos. Que no se apure.', 'Paró en buen momento. Si calienta rápido las gomas, recupera todo lo que perdió.']);
g('box_lento', 'r', 2, ['¡No sale! ¡No sale! ¡Hay un problema con una rueda!', '¡Se demora la parada! ¡Se le va el tiempo ahí parado!']);
g('box_otro', 'r', 1, ['A boxes… entra a cambiar gomas {piloto}', '{piloto} … va a la calle de boxes. Se mueve la estrategia.', 'Hay movimiento en los garajes… para {piloto}']);

// ---------------- sistemas ----------------
g('rebufo', 'r', 1, ['Se mete en la estela… agarra velocidad… ¡mirá cómo se le acerca!', 'Va chupado atrás del rival… en la recta puede ser.', 'Rebufo puro… el coche de adelante le abre el aire como una puerta.', 'Agachadito en la estela… y contando los metros.']);
g('rebufo', 'c', 0, ['Detrás del otro coche hay menos aire: se gana velocidad sin gastar nada. Regalo de la física.', 'La clave es salir del rebufo lo más tarde posible. Si se abre antes, choca contra una pared de aire.']);
g('overtake', 'r', 2, ['¡Activa el Overtake! ¡Ahí va toda la energía!', '¡Aprieta el botón y sale catapultado!', '¡Ahora tiene Overtake! ¡Que se cuide el de adelante!', '¡Potencia extra! ¡Se lo va a llevar por delante en la recta!', '¡Se viene con todo! ¡Overtake encendido!']);
g('overtake', 'c', 0, ['Que lo guarde para la salida de la curva… ahí la energía rinde el doble.', 'No hay que gastarlo todo en una recta. En dos toques puede ser más dañino.']);
g('overtake_rival', 'r', 2, ['¡Ojo, que el de atrás tiene Overtake! ¡Se viene, se viene!', '¡Le cargaron la energía al rival! ¡Ahora hay que aguantar!', '¡Peligro en la recta! ¡El que persigue tiene Overtake!']);

// ---------------- incidentes ----------------
g('choque_yo', 'r', 3, [
  '¡Nooo! ¡Contra el muro nuestro piloto!',
  '¡Se fue, se fue! ¡Golpe durísimo!',
  '¡Ay, ay, ay! ¡Pegó fuerte! ¡Pegó muy fuerte!',
  '¡Se quedó sin pista! ¡Impacto contra las protecciones!',
  '¡Uf… cómo sonó eso! A ver si puede seguir…',
]);
g('choque_yo', 'c', 1, ['Se le fue de atrás en el momento de mayor carga… cuando pasa eso, ya sos pasajero.', 'Hay que revisar la suspensión y el alerón. Después de un golpe así, nada queda derecho.', 'Pisó la parte sucia… un dedo afuera de la trazada y se terminó el agarre.']);
g('contacto', 'r', 2, ['¡Se tocaron! ¡Hubo contacto!', '¡Chapa con chapa! ¡Vuelan pedacitos!', '¡Se dieron! ¡Ninguno quiso aflojar!', '¡Roce entre los dos… y milagro, siguen!']);
g('contacto', 'c', 0, ['Para mí, incidente de carrera. Los dos fueron a buscar el mismo metro de asfalto.', 'Los comisarios lo van a mirar. Había lugar… pero poquito.']);
g('choque_otro', 'r', 3, ['¡Accidente! ¡Hay un coche contra el muro!', '¡Se fue afuera! ¡Qué golpe, señores!', '{piloto} … ¡contra las protecciones! ¡Se terminó la carrera para él!', '¡Atención en la pista! ¡Accidente de {piloto}']);
g('trompo', 'r', 3, ['¡Trompo! ¡Se le dio vuelta el coche!', '¡Giró completo! ¡Y todavía está en carrera!', '¡Se le fue de cola! ¡Media vuelta y mirando al revés!']);
g('fuera', 'r', 2, ['¡Se va larguísimo! ¡Se fue a pasear por afuera!', '¡Afuera! ¡Pierde tiempo, pierde agarre… pero vuelve!', '¡Bloqueó y siguió de largo!', '¡Se comió la curva! ¡Está levantando tierra por todos lados!']);
g('fuera', 'c', 0, ['Entró pasado. Ahora tiene las gomas sucias… las dos próximas curvas, con mucho cuidado.', 'Frenó sobre la parte irregular y se le bloqueó la rueda de adentro. Pasa.']);
g('dano', 'r', 2, ['¡Tiene daños! ¡El alerón está roto!', '¡Mirá ese coche! ¡Le falta un pedazo!', 'Sigue… pero ese coche ya no es el mismo.']);
g('dano', 'c', 0, ['Sin ese alerón pierde carga adelante. El coche no le va a querer doblar.', 'Está arrastrando el fondo… son varias décimas por vuelta, como mínimo.']);
g('abandono', 'r', 2, ['{piloto} … se queda. Terminó la carrera para él.', '¡Se detiene un coche! ¡Hay abandono! Es {piloto}', 'Se bajó otro de la fiesta… no va más {piloto}']);
g('bandera', 'r', 2, ['¡Bandera amarilla! ¡Cuidado, hay peligro en la pista!', '¡Amarillas! ¡Acá no se puede pasar a nadie!', '¡Flamea la amarilla! ¡Hay que levantar!']);
g('doble_amarilla', 'r', 2, ['¡Doble amarilla! ¡Coche detenido en plena pista!', '¡Atención, doble bandera amarilla! ¡A bajar el ritmo ya!']);
g('verde', 'r', 2, ['¡Bandera verde! ¡Se acabó la tregua!', '¡Pista libre otra vez! ¡A fondo!']);
g('azul', 'r', 1, ['Bandera azul… viene un coche más rápido y tiene que dejarlo pasar.', 'Lo van a doblar… que se corra y no se complique.']);
g('sc', 'r', 2, ['¡Coche de seguridad virtual! ¡Todos a respetar el tiempo marcado!', '¡Neutralizada la carrera! ¡Nadie puede pasar a nadie!', '¡Se congela todo! ¡Safety car virtual en pista!']);
g('sc', 'c', 0, ['Para el que no paró todavía, esto es un regalo del cielo. Entrar ahora cuesta casi la mitad.', 'Que no dejen enfriar las gomas… cuando se reanude, el que esté dormido pierde tres puestos.']);
g('sc_fin', 'r', 3, ['¡Se termina el virtual! ¡A fondo otra vez!', '¡Se reanuda! ¡Se reanuda la carrera!', '¡Verde, verde! ¡Vuelve la batalla!']);
g('sancion', 'r', 2, ['¡Sanción para nuestro piloto! Le suman tiempo por exceder los límites.', 'Llegó la mala noticia de los comisarios… penalización.', '¡Lo castigaron! Demasiadas veces afuera de la línea blanca.']);
g('sancion', 'c', 0, ['Medio segundo parece nada… hasta que perdés una posición por una décima.', 'Se la buscó. La línea blanca es la pared… hay que manejar como si lo fuera.']);
g('aviso', 'r', 1, ['Le anotan otro aviso por límites de pista… ojo, que se le junta.', 'Se fue apenitas de la raya… y dirección de carrera lo vio.']);

// ---------------- clima ----------------
g('lluvia', 'r', 2, ['¡Empieza a llover! ¡Ahora sí que cambió todo!', '¡Gotas en la visera! ¡Se viene el agua, señores!', '¡Llueve! ¡Llueve! ¡Y acá se separan los grandes de los buenos!', '¡Se largó con todo! ¡Es una pista de patinaje!']);
g('lluvia', 'c', 0, ['Ojo con los pianos y las líneas pintadas… con agua, son jabón.', 'Hay que buscar la parte de afuera de la curva. Ahí el asfalto tiene menos goma, y con lluvia agarra más.', 'El dilema de siempre: ¿intermedias ya, o una vuelta más? El que acierta, gana la carrera.', 'Manos suaves y pies de seda. Con agua, el que se apura, se va.']);
g('mojado', 'r', 1, ['Se levanta una nube de agua atrás de cada coche… ahí adentro no se ve nada.', 'Van a ciegas, señores… a ciegas, a trescientos por hora.']);
g('seca', 'r', 1, ['Paró el agua… se empieza a dibujar la huella seca.', 'Se va secando la pista… y las gomas de lluvia empiezan a sufrir.']);
g('seca', 'c', 0, ['Hay una sola línea seca. Para pasar hay que pisar el agua… hace falta mucho valor.', 'Si se queda con goma de lluvia sobre asfalto seco, la destroza en tres vueltas.']);
g('nublado', 'c', 0, ['Miren esas nubes… el radar está dudoso. En el muro nadie despega los ojos de la pantalla.', 'Cielo cerrado y asfalto más fresco. Buen día para el motor, difícil para las gomas.']);

// ---------------- final ----------------
g('ultimas', 'r', 2, ['Quedan poquitas vueltas… ahora o nunca.', 'Entramos en la recta final de la carrera… se acabaron los cálculos.', 'Se terminan las vueltas… y todavía no hay nada dicho.']);
g('ultima', 'r', 3, [
  '¡Última vuelta! ¡A dejarlo todo, a dejarlo todo!',
  '¡Una vuelta! ¡Una sola! ¡Que alguien me sostenga!',
  '¡Entramos en el último giro! ¡No parpadeen!',
  '¡Última vuelta, señores! ¡Acá no se guarda nada!',
  '¡Suena la campana! ¡Último giro y todos al límite!',
]);
g('ultima_lider', 'r', 3, [
  '¡Última vuelta y es líder nuestro piloto! ¡Falta tan poquito!',
  '¡Está a una vuelta de la gloria! ¡Que no se le escape!',
  '¡Lidera y entra al último giro! ¡Aguantá, corazón!',
]);
g('ultima_tec', 'c', 1, ['Ahora se usa todo: energía, goma, frenos… ya no hay mañana.', 'Si va a intentarlo, que sea en la última frenada fuerte. No hay otro lugar.', 'Que respire hondo. Las últimas curvas las gana la cabeza.']);
g('victoria', 'r', 3, [
  '¡Ganó, ganó, ganó! ¡Victoria de nuestro piloto! ¡Qué carrera, por favor!',
  '¡Bandera a cuadros! ¡Es suya! ¡La carrera es toda suya!',
  '¡Se terminó! ¡Primero! ¡Primerísimo! ¡Se abraza todo el muro!',
  '¡La cruza en soledad y levanta el puño! ¡Triunfazo!',
  '¡Lo soñó, lo peleó… y lo ganó! ¡Victoria inolvidable!',
  '¡No hay nadie adelante! ¡No hay nadie! ¡Ganó nuestro piloto!',
]);
g('victoria', 'c', 1, ['Carrera completa. Fue rápido cuando tenía que serlo, y frío cuando hacía falta.', 'Lo ganó en los detalles. Ni un error en los momentos calientes.', 'Hoy manejó como si llevara diez años en esto. Chapeau.']);
g('victoria_otro', 'r', 3, [
  '{piloto} … ¡gana la carrera! ¡Bandera a cuadros!',
  '¡Se acabó! ¡El ganador es {piloto}',
  '{piloto} … ¡cruza la línea y es victoria! ¡Tremendo trabajo!',
  '¡Triunfo, y qué triunfo, de {piloto}',
  '¡Bandera a cuadros para el ganador! ¡Festeja {piloto}',
]);
g('podio', 'r', 3, [
  '¡Podio! ¡Podio para nuestro piloto! ¡Se lo merece!',
  '¡Cruzó la meta entre los tres! ¡A festejar arriba!',
  '¡Hay trofeo para nuestro piloto! ¡Qué manera de correr!',
  '¡Entre los tres mejores! ¡Preparen el champán!',
]);
g('meta_puntos', 'r', 2, ['Bandera a cuadros… y nuestro piloto se lleva puntos importantes a casa.', '¡Terminó! Entre los diez… sólido, trabajado, con premio.', 'Cruza la meta… no hubo podio, pero sí puntos. Y valen.']);
g('meta_fuera', 'r', 1, ['Llegó nuestro piloto… fuera de los puntos. Habrá que masticar bronca y volver.', 'Bandera a cuadros… no fue el día. Pero carreras quedan muchas.', 'Se terminó… no alcanzó, pero lo dejó todo ahí.']);
g('meta_tec', 'c', 0, ['Hay cosas buenas para rescatar. El ritmo estuvo… faltó concretar en el tráfico.', 'Le sirve como experiencia. Los datos de hoy van a valer mucho en la próxima.', 'Se fue apagando con las gomas. Ahí tienen tarea para el lunes.']);
g('podio_cer', 'r', 2, ['¡Y ahí están los tres! ¡Suena la música, vuela el champán!', 'Qué imagen… el sol en los trofeos y los mecánicos cantando abajo.', '¡Aplausos para los tres! ¡Qué carrera nos regalaron!']);
g('cierre', 'r', 1, ['Y así se va una carrera de las que se cuentan. Gracias por acompañarnos.', 'Bajamos el telón… nos encontramos en la próxima. ¡Hasta entonces!', 'Nos quedamos sin aire y sin voz… hasta la próxima, amigos.']);
g('cierre', 'c', 0, ['Un placer. Para verla otra vez con calma… y con el lápiz en la mano.', 'Gracias a todos. Hoy ganó el que mejor pensó, no solo el que más corrió.']);

// ---------------- clasificación, libres y contrarreloj ----------------
g('clasi', 'r', 1, ['Se abre la pista… clasificación. El reloj, la pista y nada más.', 'Hoy no hay rivales… hay décimas. Empieza la clasificación.', 'Semáforo verde a la salida de boxes… y a buscar la vuelta perfecta.']);
g('clasi', 'c', 0, ['Una vuelta para calentar, una para volar. Si se apura en la primera, arruina la segunda.', 'La pista mejora a cada minuto. El último en salir tiene premio… y también más riesgo.', 'Acá todo es preparación: gomas en temperatura, batería llena y la cabeza limpia.']);
g('clasi_vuelta', 'r', 2, ['¡Viene en vuelta rápida! ¡Parciales tremendos!', '¡Mejora, mejora nuestro piloto!', '¡Bajó su tiempo! ¡Y todavía le queda algo guardado!', '¡Qué vuelta! ¡Limpia de punta a punta!']);
g('clasi_anulada', 'r', 1, ['Le borran la vuelta… se pasó de los límites. Qué lástima.', 'Era una gran vuelta… era. Anulada por salirse de la línea.']);
g('clasi_pole', 'r', 3, ['¡Pole! ¡Pole position para nuestro piloto!', '¡El más rápido de todos! ¡Mañana larga adelante!', '¡Nadie pudo con ese tiempo! ¡La pole es suya!']);
g('clasi_fin', 'r', 2, ['¡Bandera a cuadros en la clasificación! La vuelta que viene es la última que cuenta.', '¡Se acabó el tiempo! ¡Ahora solo valen los que ya están lanzados!']);
g('clasi_pasa', 'r', 2, ['¡Pasó el corte! ¡Sigue en carrera por la pole!', '¡Adentro! ¡Nuestro piloto avanza a la siguiente tanda!']);
g('clasi_eliminado', 'r', 1, ['Se queda afuera nuestro piloto… por muy poquito, pero afuera.', 'No alcanzó la vuelta… hasta acá llegó la clasificación.']);
g('libres', 'r', 0, ['Entrenamientos libres… hoy no se gana nada, pero se aprende todo.', 'Sesión de trabajo… vueltas, datos, y a encontrarle el gusto al circuito.']);
g('contrarreloj', 'r', 1, ['Pista vacía, reloj en marcha… nuestro piloto contra sí mismo.', 'Contrarreloj… acá no hay excusas ni tráfico. Solo talento.', 'Él, el coche y el cronómetro… no hace falta nada más.']);
g('contrarreloj_rec', 'r', 3, ['¡Récord! ¡Rompió su propia marca!', '¡Nueva mejor marca personal! ¡Qué vuelta redonda!']);

// ---------------- relleno (carrera tranquila) ----------------
g('relleno', 'r', 0, [
  'Se estabilizan las posiciones… pero esto cambia en un segundo.',
  'Qué ruido hermoso cuando pasan todos juntos por la recta…',
  'Miren la concentración… no hay un movimiento de más en ese volante.',
  'Se hace larga la espera para los mecánicos… viven la carrera con los dientes apretados.',
  'Momento de calma… de esos que siempre anuncian tormenta.',
  'La gente no para de alentar… qué marco tiene hoy este circuito.',
  'Vuelta a vuelta, metro a metro… así se construye una carrera.',
  'Van a más de trescientos… y desde acá parece fácil.',
]);
g('relleno', 'c', 0, [
  'En esa frenada el piloto aguanta cinco veces su propio peso. Y lo hace setenta veces por carrera.',
  'La temperatura de los frenos pasa los ochocientos grados… por eso los ven al rojo vivo.',
  'Cada piloto pierde más de dos kilos por carrera. Es un deporte físico, aunque estén sentados.',
  'La mitad de la potencia, hoy, es eléctrica. Administrarla es tan importante como frenar tarde.',
  'El fondo del coche genera buena parte del agarre. Por eso sufren tanto cuando rebotan.',
  'Fíjense en las manos: correcciones mínimas, todo el tiempo. El coche nunca va derecho.',
  'Cuando se corre tan cerca, el coche de atrás respira aire caliente. El motor lo siente.',
  'Lo que no se ve es la charla por radio… están ajustando el reparto de frenada curva por curva.',
]);
g('repeticion', 'r', 1, ['Miremos otra vez esa maniobra… porque es una joya.', 'Ahí está la repetición… qué lindo se ve en cámara lenta.']);
g('repeticion', 'c', 0, ['Acá se ve bien: suelta el freno, gira… y el coche rota solo. Impecable.', 'En la repetición se nota… había medio metro. Y le sobró la mitad.']);

// ---------------- radio del ingeniero ----------------
g('ing_salida', 'i', 0, ['Bien la salida. Cabeza fría, la carrera es larga.', 'Todo en orden en el coche. Calienta gomas y mantén posición.']);
g('drs', 'r', 2, ['¡Se abre el alerón! ¡DRS y a buscarlo en la recta!', '¡Tiene DRS! ¡Se le acerca metro a metro!', '¡Con el DRS abierto va mucho más rápido! ¡Ahora o nunca!']);
g('drs_rival', 'r', 2, ['¡El de atrás abrió el DRS! ¡Se viene, se viene!', '¡Ojo con los espejos, que el rival tiene DRS!', '¡DRS para el que persigue! ¡Hay que aguantar hasta la frenada!']);
g('ing_ataca', 'i', 0, ['Lo tienes a menos de un segundo. Pasa así la detección y tendrás DRS.', 'Lo tienes a menos de un segundo. Prepara el Overtake.', 'Estás más rápido que él. Paciencia y a por ello.', 'Está sufriendo con las traseras. Presiónalo.', 'Aire limpio en la recta. Es el momento.']);
g('ing_defiende', 'i', 0, ['Coche a menos de un segundo detrás. Cuida la salida de curva.', 'El de atrás tiene Overtake. Defiende por dentro.', 'Tranquilo, vas bien. No mires los espejos.']);
g('ing_gomas', 'i', 0, ['Las gomas están cayendo. Suaviza las entradas.', 'Desgaste alto. Piensa en parar pronto.', 'Temperatura alta detrás. Menos acelerador a la salida.', 'Gomas en ventana. Puedes apretar.']);
g('ing_box', 'i', 0, ['Entra esta vuelta. Box, box.', 'Confirmado, paramos. Limitador en la línea.', 'Gomas listas. Te esperamos en el box.']);
g('ing_boxsale', 'i', 0, ['Buena parada. Primera vuelta con cuidado, gomas frías.', 'Pista libre delante. A tirar.']);
g('ing_dano', 'i', 0, ['Tenemos daños en el alerón. Dinos cómo sientes el coche.', 'Vemos pérdida de carga. Piensa en entrar a reparar.', '¿Estás bien? El coche parece entero.']);
g('ing_limites', 'i', 0, ['Cuidado con los límites. Uno más y es sanción.', 'Nos han avisado por límites de pista. Deja margen.']);
g('ing_ultima', 'i', 0, ['Última vuelta. Usa todo lo que quede.', 'Última vuelta. Trae el coche a casa.']);
g('ing_lluvia', 'i', 0, ['Empieza a llover. Avísanos cuando quieras intermedias.', 'La pista se está secando. Atento al cruce de gomas.']);
g('ing_sc', 'i', 0, ['Virtual desplegado. Respeta el delta.', 'Se acaba el virtual. Prepárate.']);
g('ing_fin', 'i', 0, ['Gran trabajo. Enorme carrera, de verdad.', 'Buen trabajo hoy. Lo revisamos juntos.', '¡Eso es! ¡Eso es! ¡Victoria, vamos!']);
g('ing_ritmo', 'i', 0, ['Buen ritmo. Sigue exactamente así.', 'Vuelta muy limpia. Repítela.', 'El líder está a tiro. Vamos sumando.']);

// ---------------- nombres: clave → cómo se pronuncia ----------------
export const NOMBRES = {
  // F1 2026
  russell: 'Rásel', antonelli: 'Antoneli', leclerc: 'Leclér', hamilton: 'Jámilton', verstappen: 'Verstápen', hadjar: 'Hadyar', norris: 'Nórris', piastri: 'Piastri',
  lawson: 'Lóson', lindblad: 'Líndblad', gasly: 'Gaslí', colapinto: 'Colapinto', bearman: 'Bérman', ocon: 'Ocón', hulkenberg: 'Júlkenberg', bortoleto: 'Bortoleto',
  sainz: 'Sáinz', albon: 'Álbon', alonso: 'Alonso', stroll: 'Strol', perez: 'Pérez', bottas: 'Botas',
  // F2 2026
  camara: 'Cámara', durksen: 'Dúrksen', miyata: 'Miyata', herta: 'Jerta', leon: 'León', tsolov: 'Tsólov', beganovic: 'Begánovich', bilinski: 'Bilinski', mini: 'Miní', goethe: 'Guete',
  montoya: 'Montoya', boya: 'Boya', stenshorne: 'Sténshorne', dunne: 'Dan', maini: 'Maini', inthraphuvasak: 'Intrafuvásak', fittipaldijr: 'Fitipaldi yúnior', shields: 'Shilds',
  varrone: 'Varrone', villagomez: 'Villagómez', vanhoepen: 'Van Júpen', bennett: 'Bénet',
  // equipos
  t_mercedes: 'Mercedes', t_ferrari: 'Ferrari', t_redbull: 'Red Bul', t_mclaren: 'Maclaren', t_racingbulls: 'Reising Buls', t_alpine: 'Alpín', t_haas: 'Jas', t_audi: 'Audi', t_williams: 'Uíliams',
  t_astonmartin: 'Aston Martin', t_cadillac: 'Cádilac', t_f2_invicta: 'Invicta', t_f2_hitech: 'Jaitec', t_f2_campos: 'Campos', t_f2_dams: 'Dams', t_f2_mp: 'eme pe Motorsport', t_f2_prema: 'Prema',
  t_f2_rodin: 'Rodín', t_f2_art: 'Art', t_f2_aix: 'Aix', t_f2_var: 'Van Amersfort', t_f2_trident: 'Tríden',
  // posiciones
  p1: 'primero', p2: 'segundo', p3: 'tercero', p4: 'cuarto', p5: 'quinto', p6: 'sexto', p7: 'séptimo', p8: 'octavo', p9: 'noveno', p10: 'décimo', p11: 'undécimo', p12: 'duodécimo', p13: 'decimotercero',
  p14: 'decimocuarto', p15: 'decimoquinto', p16: 'decimosexto', p17: 'decimoséptimo', p18: 'decimoctavo', p19: 'decimonoveno', p20: 'vigésimo', p21: 'vigésimo primero', p22: 'vigésimo segundo',
  // circuitos
  c_monza: 'Monza', c_montecarlo: 'Montecarlo', c_silverstone: 'Sílverston', c_spa: 'Espá Francorchamps', c_suzuka: 'Suzuka', c_interlagos: 'Interlagos', c_marinabay: 'Marina Bei', c_sakhir: 'Sajir',
  c_albertpark: 'Álbert Park', c_montreal: 'Montreal', c_zandvoort: 'Zándfort', c_yasmarina: 'Yas Marina', c_imola: 'Ímola'
};
// clave de nombre a partir de un apellido o de «G. Russell»: sin tildes, sin inicial, solo letras
export const claveNombre = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^\S\.\s*/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
