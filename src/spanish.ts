// ===== spanish.ts =====
// Every Spanish word in Agave, in one place, so someone can read it top to bottom and fix it.
//
// HOW TO READ IT    the English is on the left, the Spanish on the right. Change only the right.
// {blanks}          get filled in ("{n}" is a number, "{drink}" a drink's name). Keep every one.
// [brackets]        mark the words that are a link. Keep them around the right words.
//
// THE VOICE         casual Mexican Spanish, the way a crew talks: tú, never usted or vosotros.
//                   Bar words people already say in English stay that way: specs, prep, 86, twist.
//
// FIXME: needs a read by a Spanish speaker who has worked in a bar or kitchen before it goes live.
// Words to double-check first (there's more than one good way to say them):
//     Heard!      "¡Enterado!"     or "¡Oído!", "¡Va!"
//     Garnish     "Garnitura"      or "Garnish", "Decoración"
//     Glass       "Vaso"           or "Copa", "Cristalería"
//     Training    "Entrenar"       or "Capacitación" (longer, has to fit a small tab)
//     the build   "la receta"      or "el spec"
//     sign off    "dar el visto bueno"   or "aprobar", "firmar"
//     Tree nuts   "Nueces de árbol"      an allergen, so it has to be clear to everyone

export const SPANISH: Record<string, string> = {

    // ===== Tabs and menus =====
    "Home": "Inicio",
    "Tonight": "Hoy",
    "Recipes": "Recetas",
    "Training": "Entrenar",
    "Stock": "Almacén",
    "Numbers": "Números",
    "Team": "Equipo",
    "People": "Gente",
    "All recipes": "Todas las recetas",
    "Menus": "Menús",
    "Prep list": "Lista de prep",
    "Event calendar": "Calendario de eventos",
    "Events": "Eventos",
    "Ingredients": "Ingredientes",
    "Classics": "Clásicos",
    "Inventory": "Inventario",
    "Products": "Productos",
    "Orders": "Pedidos",
    "Invoices": "Facturas",
    "Vendors": "Proveedores",
    "Waste": "Merma",
    "Overview": "Resumen",
    "Your week": "Tu semana",
    "Menu engineering": "Análisis del menú",
    "All locations": "Todos los locales",
    "Variance": "Faltantes",
    "Sales": "Ventas",
    "Settings": "Ajustes",
    "All pages": "Todas las páginas",
    "Your locations": "Tus locales",
    "Your other locations": "Tus otros locales",
    "Join a team or open a location": "Únete a un equipo o abre un local",
    "Your recipes": "Tus recetas",
    "My recipes": "Mis recetas",
    "Add or scan": "Agregar o escanear",
    "Call it: find a recipe, 86 something, add or scan": "Pídelo: busca una receta, marca un 86, agrega o escanea",
    "Profile and settings": "Perfil y ajustes",
    "Send feedback": "Mándanos tu opinión",
    "Sign out": "Cerrar sesión",
    "Close": "Cerrar",
    "Loading…": "Cargando…",
    "Saved": "Guardado",
    "Saving…": "Guardando…",
    "Offline": "Sin conexión",
    "Offline · {n} waiting": "Sin conexión · {n} por enviar",
    "Managers only": "Solo para managers",
    "Your account can see the recipes and menus shared with staff, train, do the prep list and log waste. Ask a manager if you need more.":
        "Con tu cuenta puedes ver las recetas y menús del equipo, entrenar, hacer la lista de prep y anotar la merma. Si necesitas algo más, pídeselo a tu manager.",
    "Go to recipes": "Ir a las recetas",
    "House recipes stay with the bar, so they can't be printed from a staff account.":
        "Las recetas de la casa se quedan en el bar, por eso no se pueden imprimir desde una cuenta del equipo.",

    // ===== Language setting =====
    "Only for you, on this device. Everyone on your team picks their own.":
        "Solo para ti, en este dispositivo. Cada quien en tu equipo escoge el suyo.",
    "Training and recipes are in Spanish so far. The rest is on its way. Names, ingredients and directions show the way your bar wrote them.":
        "Por ahora están en español el entrenamiento y las recetas. Lo demás viene en camino. Los nombres, ingredientes e instrucciones salen como los escribió tu bar.",

    // ===== Measurements setting =====
    "Measurements": "Medidas",
    "US": "EE. UU.",
    "Metric": "Métrico",
    "Changes how recipes and training show amounts, only for you, on this device. Costs, counts and orders stay the same.":
        "Cambia cómo ves las cantidades en las recetas y el entrenamiento, solo para ti, en este dispositivo. Los costos, conteos y pedidos quedan igual.",

    // ===== Training: the page =====
    "Learn the house specs and how to sell them. Cards come from your own recipes, so they're always current.":
        "Apréndete los specs de la casa y cómo venderlos. Las tarjetas salen de las recetas de tu bar, así que siempre están al día.",
    "Classics library": "Los clásicos",
    "Study": "Estudiar",
    "Everything we sell": "Todo lo que vendemos",
    "Every cocktail": "Todos los cocteles",
    "Practice": "Practicar",
    "Selling": "Vender",
    "Flashcards": "Tarjetas",
    "Quiz": "Quiz",
    "Nothing on a menu yet. Give recipes a menu price or put them on a [menu].":
        "Todavía no hay nada en un menú. Ponles precio a las recetas o agrégalas a un [menú].",
    "No cocktails with a build to study yet. Add some [recipes], or start from the [classics].":
        "Todavía no hay cocteles para estudiar. Agrega unas [recetas] o empieza con los [clásicos].",
    "The quiz also asks about products with [tasting notes].":
        "El quiz también pregunta por los productos que tienen [notas de cata].",

    // ===== Training: practice =====
    "{n} of {total} learned": "Te sabes {n} de {total}",
    "Last practiced {date}": "Última práctica: {date}",
    "Not started": "Sin empezar",
    "See a drink's name, say the build from memory, then flip and check. Drinks you miss come back tomorrow; ones you know wait a few days.":
        "Ves el nombre del trago, dices la receta de memoria, volteas y checas. Los que falles regresan mañana; los que ya te sabes, en unos días.",
    "Practice {n} drink": "Practica {n} trago",
    "Practice {n} drinks": "Practica {n} tragos",
    "Nothing due today. New drinks and anything you miss show up here.":
        "Hoy no te toca nada. Aquí salen los tragos nuevos y los que falles.",
    "Nothing due right now": "Por ahora no te toca nada",
    "You know everything that's due. New and missed drinks come back here, so check again tomorrow.":
        "Ya te sabes todo lo que tocaba. Aquí salen los tragos nuevos y los que falles, así que date una vuelta mañana.",
    "Back": "Regresar",
    "Round done": "¡Ronda terminada!",
    "{n} of {total} right the first time.": "{n} de {total} bien a la primera.",
    "Missed drinks come back tomorrow; the ones you know come back in a few days.":
        "Los que fallaste regresan mañana; los que ya te sabes, en unos días.",
    "Done": "Listo",
    "Stop": "Parar",
    "{n} of {total}": "{n} de {total}",
    "From memory": "De memoria",
    "Say the build: what goes in, how much, the glass and the garnish. In your head or out loud.":
        "Di la receta: qué lleva, cuánto, el vaso y la garnitura. En tu mente o en voz alta.",
    "Tap to check": "Toca para checar",
    "What did you get right?": "¿Qué te salió bien?",
    "Amounts": "Cantidades",
    "Glass": "Vaso",
    "Garnish": "Garnitura",
    "none": "nada",
    "Got it all": "Me lo supe todo",
    "Missed it": "No me lo supe",
    "Save": "Guardar",
    "ONE THING IS OFF. TAP IT.": "HAY UN ERROR. TÓCALO.",
    "✓ Good eye.": "✓ ¡Buen ojo!",
    "That one's right.": "Esa está bien.",
    "Next": "Siguiente",
    "It's {what}": "Lleva {what}",
    "It's {right}, not {wrong}": "Lleva {right}, no {wrong}",
    "It's served in a {glass}": "Va en {glass}",
    "The garnish is {garnish}": "La garnitura es {garnish}",

    // The pattern behind a drink
    "The sour": "El sour",
    "spirit {a} · citrus {b} · sweet {c}": "destilado {a} · cítrico {b} · dulce {c}",
    "The highball": "El highball",
    "spirit {a}, topped with {mixer}": "destilado {a}, se llena con {mixer}",
    "The old fashioned": "El old fashioned",
    "spirit, a little sweet, bitters, stirred": "destilado, un toque dulce, bitters, mezclado con cuchara",
    "Spirit-forward": "Cargado al destilado",
    "spirit with a modifier, stirred": "destilado con vermut o licor, mezclado con cuchara",

    // ===== Training: flashcards and quiz =====
    "Deck done": "¡Se acabaron las tarjetas!",
    "You went through all {n} cards.": "Ya viste las {n} tarjetas.",
    "Go again": "Otra vez",
    "{n} to go": "faltan {n}",
    "Show the front": "Ver el frente",
    "Show the spec": "Ver el spec",
    "Say the build, then tap to check": "Di la receta y toca para checar",
    "Again": "Otra vez",
    "Heard!": "¡Enterado!",
    "Add a couple more recipes to make a quiz.": "Agrega un par de recetas más para armar un quiz.",
    "Question {n} of {total}": "Pregunta {n} de {total}",
    "Which drink is this?": "¿Qué trago es este?",
    "How much {what} goes in a {drink}?": "{drink}: ¿cuánto lleva de {what}?",
    "What glass is a {drink} served in?": "{drink}: ¿en qué vaso va?",
    "Which product is this?": "¿Qué producto es este?",
    "Right.": "¡Eso!",
    "Not quite.": "Casi.",
    "See score": "Ver resultado",
    "Perfect. You know the menu.": "¡Perfecto! Te sabes el menú.",
    "Here's what to go over:": "Esto es lo que hay que repasar:",
    "New quiz": "Otro quiz",

    // ===== Training: selling =====
    "Sell it": "Véndelo",
    "A guest points at it on the menu: \"What's that like?\"": "Un cliente lo señala en el menú: \"¿Qué tal está ese?\"",
    "A guest asks: \"What kind of beer is that?\"": "Un cliente pregunta: \"¿Qué tipo de cerveza es esa?\"",
    "A guest asks: \"Is that good? What's in it?\"": "Un cliente pregunta: \"¿Está bueno? ¿Qué lleva?\"",
    "Say what you'd tell them, out loud.": "Di en voz alta lo que le dirías.",
    "Say what you'd tell them, out loud, and what you'd suggest with it.": "Di en voz alta lo que le dirías y con qué se lo recomendarías.",
    "No selling line yet.": "Todavía no hay frase para venderlo.",
    "No selling line yet. Here's the story behind it:": "Todavía no hay frase para venderlo. Esta es su historia:",
    "Write one": "Escribe una",
    "In it": "Lleva",
    "Goes with": "Va bien con",
    "What did you cover?": "¿Qué mencionaste?",
    "Described it": "Cómo es",
    "Knew the allergens": "Los alérgenos",
    "Suggested a pairing": "Con qué va bien",
    "Again later": "Al rato otra vez",
    "Practice again": "Practicar otra vez",
    "{n} of {total} done": "{n} de {total} listos",
    "Nice selling": "¡Qué buen vendedor!",
    "You went through all {n}. Say them to a coworker before shift and they'll stick.":
        "Ya pasaste los {n}. Díselos a un compañero antes del turno y se te van a quedar.",

    // ===== Training: the team (managers) =====
    "Sign in and invite your team to see everyone's training here.": "Inicia sesión e invita a tu equipo para ver aquí cómo va cada quien.",
    "never": "nunca",
    "today": "hoy",
    "yesterday": "ayer",
    "{n}d ago": "hace {n} d",
    "this menu": "este menú",
    "Did you watch {name} make a few drinks from {menu}? Sign them off?": "¿Ya viste a {name} preparar unos tragos de {menu}? ¿Le das el visto bueno?",
    "{name} is signed off": "{name} ya tiene el visto bueno",
    "{n} ready for sign-off": "{n} por recibir el visto bueno",
    "They know every drink in the app. Watch them make a few, then tap Sign off.":
        "Ya se saben todos los tragos en la app. Velos preparar unos cuantos y toca Visto bueno.",
    "No one on the team yet.": "Todavía no hay nadie en el equipo.",
    "Signed off": "Visto bueno",
    "Sign off": "Visto bueno",
    "Undo the sign-off": "Quitar el visto bueno",
    "Spec changes": "Cambios de specs",
    "new": "nuevo",
    "{n} of {total} heard": "{n} de {total} enterados",
    "Most missed": "Los que más se fallan",
    "{n} miss": "{n} falla",
    "{n} misses": "{n} fallas",
    "Worth a quick walk-through at pre-shift.": "Vale la pena darles una repasada antes del turno.",

    // What someone missed (saved in English, shown like this)
    "ingredients": "ingredientes",
    "amounts": "cantidades",
    "glass": "vaso",
    "garnish": "garnitura",
    "spot the mistake": "encontrar el error",

    // ===== Recipes =====
    "Cocktail": "Coctel",
    "Dish": "Platillo",
    "Beer": "Cerveza",
    "Prep": "Prep",
    "Cocktails": "Cocteles",
    "Dishes": "Platillos",
    "Preps": "Preps",
    "{n} recipe": "{n} receta",
    "{n} recipes": "{n} recetas",
    "{n} drink or dish": "{n} trago o platillo",
    "{n} drinks and dishes": "{n} tragos y platillos",
    "{n} prep": "{n} prep",
    "{n} preps": "{n} preps",
    "Search": "Buscar",
    "Search recipes": "Buscar recetas",
    "Scan recipes": "Escanear recetas",
    "New recipe": "Receta nueva",
    "Nothing called “{search}”. Try an ingredient, like “lime”.": "No hay nada con “{search}”. Prueba con un ingrediente, como “lime”.",
    "Opened most": "Las que más abres",
    "On the menu": "En el menú",
    "See all": "Ver todas",
    "No recipes yet. Scan a recipe book, or tap + to write one.": "Todavía no hay recetas. Escanea un recetario o toca + para escribir una.",
    "Needs a look": "Échales un ojo",
    "No price yet for {what}": "Falta el precio de {what}",
    "Also in Recipes": "También en Recetas",
    "Only you see these, wherever you work.": "Solo tú las ves, trabajes donde trabajes.",
    "The house specs. Tap one for the build.": "Los specs de la casa. Toca uno para ver la receta.",
    "Tap one to cook it.": "Toca una para prepararla.",
    "Costed to the penny.": "Costeadas al centavo.",
    "No recipes shared with staff yet.": "Todavía no hay recetas compartidas con el equipo.",
    "No recipes match that search.": "Ninguna receta coincide con tu búsqueda.",
    "has {what}": "lleva {what}",
    "Ones you created. They go with you.": "Las que tú creaste. Se van contigo.",
    "Keep your own creations. They stay yours wherever you work.": "Guarda tus creaciones. Son tuyas, trabajes donde trabajes.",

    // One recipe
    "Recipe not found": "No encontramos esa receta",
    "house prep": "prep de la casa",
    "Contains {list}": "Contiene {list}",
    "No ingredients yet.": "Todavía no hay ingredientes.",
    "Print": "Imprimir",
    "the bar": "el bar",
    "House recipe of {name}. It stays with the bar, so it can't be copied or printed.":
        "Receta de la casa de {name}. Se queda en el bar, por eso no se puede copiar ni imprimir.",
    "Full screen": "Pantalla completa",
    "Full screen, for making it": "Pantalla completa, para prepararla",

    // List or grid
    "Recipe layout": "Cómo se ve la receta",
    "List": "Lista",
    "Grid": "Cuadrícula",
    "Slide for more steps →": "Desliza para ver más pasos →",
    "No grid for this one yet.": "Esta receta todavía no tiene cuadrícula.",

    // Making a grid for a food recipe
    "Make a grid": "Hacer cuadrícula",
    "Make a grid (needs a signal)": "Hacer cuadrícula (necesita señal)",
    "Sorting the steps…": "Acomodando los pasos…",
    "Fix the grid": "Arreglar la cuadrícula",
    "Check the grid": "Revisa la cuadrícula",
    "Does each step have the right ingredients? Tap a step below to fix it.": "¿Cada paso tiene los ingredientes correctos? Toca un paso aquí abajo para arreglarlo.",
    "{name} isn't in any step yet.": "{name} todavía no está en ningún paso.",
    "What step {n} makes isn't used yet. Tick it in a later step.": "Lo que sale del paso {n} todavía no se usa. Márcalo en un paso de más adelante.",
    "Look twice at {name}: step {n} mentions it.": "Échale otro ojo a {name}: el paso {n} lo menciona.",
    "The steps don't add up yet. Tap one to fix it.": "Los pasos todavía no cuadran. Toca uno para arreglarlo.",
    "what step {n} made": "lo que salió del paso {n}",
    "What step {n} made": "Lo que salió del paso {n}",
    "nothing goes in": "no lleva nada",
    "It's right, save it": "Está bien, guardar",
    "I looked twice, save it": "Ya la revisé bien, guardar",
    "Remove the grid": "Quitar la cuadrícula",
    "Grid saved": "Cuadrícula guardada",
    "Grid removed": "Cuadrícula quitada",
    "Everyone who can see this recipe can switch to it.": "Todos los que ven esta receta ya la pueden usar.",
    "A grid needs at least 2 ingredients.": "La cuadrícula necesita al menos 2 ingredientes.",
    "Add directions first, then make a grid.": "Primero agrega las instrucciones y luego haz la cuadrícula.",
    "An ingredient is listed twice. Add a note to each, like \"for the pan\", and try again.": "Un ingrediente está dos veces. Ponle una nota a cada uno, como \"para el sartén\", e intenta otra vez.",
    "An ingredient goes in at more than one step, so this reads best as a list.": "Un ingrediente va en más de un paso, así que esta se lee mejor como lista.",
    "This recipe is too long for a grid.": "Esta receta es muy larga para una cuadrícula.",
    "Couldn't make the grid right now. Try again in a minute.": "No se pudo hacer la cuadrícula en este momento. Intenta otra vez en un minuto.",
    "The recipe changed while the grid was being made. Try again.": "La receta cambió mientras se hacía la cuadrícula. Intenta otra vez.",
    "These directions couldn't be sorted safely, so this one stays a list.": "No se pudieron acomodar bien estas instrucciones, así que esta se queda como lista.",

    // Full screen, while making it
    "Makes {amount}": "Rinde {amount}",
    "{n} drink": "{n} trago",
    "{n} drinks": "{n} tragos",
    "{n} servings": "{n} porciones",
    "Screen stays on": "Pantalla prendida",
    "Screen may dim": "Puede apagarse",
    "The screen won't go to sleep": "La pantalla se queda prendida",
    "This device may still dim the screen": "Este dispositivo todavía puede apagar la pantalla",
    "Batch size": "Tamaño del batch",
    "Steps": "Pasos",
    "No directions yet.": "Todavía no hay instrucciones.",
    "Step {n} done": "Paso {n} listo",
    "Mark step {n} done": "Marcar el paso {n} como listo",
    "Done!": "¡Listo!",

    // ===== Typing a recipe in Spanish =====
    "Type your recipe": "Escribe tu receta",
    "Write it the way you'd say it. Agave sorts out the ingredients, amounts and steps.":
        "Escríbela como la dirías. Agave acomoda los ingredientes, las cantidades y los pasos.",
    "Salsa verde: 2 lb tomatillos, 3 cloves garlic, a bunch of cilantro, salt to taste. Boil the tomatillos 10 minutes, then blend it all.":
        "Salsa verde: 2 lb de tomatillo, 3 dientes de ajo, un manojo de cilantro, sal al gusto. Hierve los tomatillos 10 minutos y licúa todo.",
    "No signal. Keep typing: it's saved on this phone, and you can read it in when you're back online.":
        "No hay señal. Síguele: se guarda en este celular y la terminas cuando vuelvas a tener conexión.",
    "Reading it…": "Leyéndola…",
    "Use the form instead": "Mejor uso el formulario",
    "What you type goes to Agave's server and to Claude (Anthropic) to be read.":
        "Lo que escribes se manda al servidor de Agave y a Claude (Anthropic) para leerlo.",
    "Couldn't read it just now. What you typed is safe here.": "No se pudo leer en este momento. Lo que escribiste sigue aquí.",
    "This location is out of recipe pages for now. Use the form, or try again later.": "A este local ya se le acabaron las lecturas de recetas por ahora. Usa el formulario o intenta más tarde.",
    "Couldn't find a recipe in that. Add the ingredients and try again.": "No encontramos una receta ahí. Agrega los ingredientes y vuelve a intentar.",
    "Is this right?": "¿Está bien así?",
    "Tap the pencil to fix anything. Nothing is saved until you say so.": "Toca el lápiz para corregir algo. No se guarda nada hasta que tú digas.",
    "Give it a name to save it.": "Ponle nombre para guardarla.",
    "Save recipe": "Guardar receta",
    "Back to what I typed": "Volver a lo que escribí",
    "Recipe saved": "Receta guardada",

    // Checking what was read (typed or scanned)
    "Page {n}": "Página {n}",
    "Serves {n}": "Para {n}",
    "Serves": "Porciones",
    "Save {name}": "Guardar {name}",
    "Picture of {name}": "Foto de {name}",
    "Edit {name}": "Editar {name}",
    "You already have this one:": "Esta ya la tienes:",
    "This one will be saved with a different name.": "Esta se guardará con otro nombre.",
    "Tick it to save this one too.": "Márcala para guardar esta también.",
    "Name": "Nombre",
    "Type": "Tipo",
    "Batch makes": "El batch rinde",
    "Batch unit": "Unidad del batch",
    "Menu price": "Precio en el menú",
    "Directions": "Instrucciones",
    "Don't keep the picture": "No guardar la foto",
    "Add a line": "Agregar un ingrediente",
    "(no name)": "(sin nombre)",
    "from {amount}": "de {amount}",
    "unit?": "¿unidad?",
    "No unit was written. Tap to pick one, or keep it as a count.": "No decía la unidad. Toca para escoger una, o déjalo por pieza.",
    "check": "revisar",
    "A close match. Make sure it's the right ingredient.": "Se parece a uno que ya tienes. Revisa que sea el correcto.",
    "Not in Agave yet. It'll be added when you save.": "Todavía no está en Agave. Se agrega cuando guardes.",
    "Amount": "Cantidad",
    "Unit": "Unidad",
    "Of what (optional)": "¿De qué? (opcional)",
    "clove, can, stick": "diente, lata, raja",
    "Ingredient": "Ingrediente",
    "New: {name}": "Nuevo: {name}",
    "New ingredient name": "Nombre del ingrediente nuevo",
    "written: {name}": "escribiste: {name}",
    "Note": "Nota",
    "chopped, to taste": "picado, al gusto",
    "Remove line": "Quitar",

    // ===== Your own recipe =====
    "Recipe name": "Nombre de la receta",
    "Added by {name}": "La agregó {name}",
    "How many it serves": "Para cuántos rinde",
    "Add an ingredient": "Agregar un ingrediente",
    "Remove": "Quitar",
    "Add": "Agregar",
    "Cancel": "Cancelar",
    "Onion": "Cebolla",
    "New amount": "Cantidad nueva",
    "New unit": "Unidad nueva",
    "New ingredient": "Ingrediente nuevo",
    "Enter an amount like 2, 3/4 or 1 1/2, or leave it blank.": "Pon una cantidad como 2, 3/4 o 1 1/2, o déjala en blanco.",
    "Add directions": "Agregar instrucciones",
    "Shake hard with ice. Double strain into a chilled coupe…": "Agita fuerte con hielo. Cuela doble en una copa coupe fría…",
    "Notes": "Notas",
    "Add a note: where it's from, tips": "Agregar una nota: de dónde es, consejos",
    "Where it's from, what you'd tweak, who it's for.": "De dónde es, qué le cambiarías, para quién es.",
    "Saved the way you typed it": "Se guardó como la escribiste",
    "It couldn't be put in English right now.": "No se pudo pasar al inglés en este momento.",
    "Delete recipe": "Borrar receta",
    "This is {name}'s recipe, so you can't change it.": "Esta receta es de {name}, por eso no la puedes cambiar.",
    "Someone else added this recipe, so you can't change it.": "Esta receta la agregó alguien más, por eso no la puedes cambiar.",
    "Want it your way? Make your own version.": "¿La quieres a tu modo? Haz tu propia versión.",
    "Make my version": "Hacer mi versión",
    "Your version is ready": "Tu versión está lista",
    "Change it however you like.": "Cámbiale lo que quieras.",

    // ===== Menus and specs =====
    "Group recipes into menus to see their margins together and print their specs for staff.":
        "Agrupa las recetas en menús para ver sus márgenes juntos e imprimir los specs para el equipo.",
    "No menus yet. A manager makes them.": "Todavía no hay menús. Los hace un manager.",
    "{n} item": "{n} receta",
    "{n} items": "{n} recetas",
    "Menu not found": "No encontramos ese menú",
    "Specs": "Specs",

    // ===== Classics =====
    "{n} classic specs. Add one and it's costed with your products, ready to make your own.":
        "{n} specs clásicos. Agrega uno y se costea con tus productos, listo para darle tu toque.",
    "Search by name or ingredient (e.g. gin)": "Busca por nombre o ingrediente (ej. gin)",
    "Search classics": "Buscar clásicos",
    "All": "Todos",
    "Sour": "Sour",
    "Highball": "Highball",
    "Tiki": "Tiki",
    "Sparkling": "Con burbujas",
    "Brunch & after dinner": "Brunch y sobremesa",
    "✓ yours": "✓ ya la tienes",
    "No classics match.": "Ningún clásico coincide.",
    "Add {n} classics to your recipes?": "¿Agregar {n} clásicos a tus recetas?",
    "Add all {n} shown to my recipes": "Agregar los {n} a mis recetas",
    "Add another copy": "Agregar otra copia",
    "Add to my recipes": "Agregar a mis recetas",
    "In your recipes": "Ya está en tus recetas",

    // ===== Allergens =====
    // Safety words: plain names everyone knows. The U.S. "tree nuts" means almonds, walnuts, pecans...
    "Milk": "Leche",
    "Egg": "Huevo",
    "Peanuts": "Cacahuate",
    "Tree nuts": "Nueces de árbol (almendra, nuez, avellana)",
    "Gluten": "Gluten",
    "Soy": "Soya",
    "Sesame": "Ajonjolí",
    "Fish": "Pescado",
    "Shellfish": "Mariscos"
};


// ===== Units: [one or less, more than one] =====
// "fl oz" is just "oz", the way people say it; the weight one says so, since they're different
export const SPANISH_UNITS: Record<string, [string, string]> = {
    "ml": ["ml", "ml"],
    "l": ["L", "L"],
    "tsp": ["cdta", "cdtas"],
    "tbsp": ["cda", "cdas"],
    "dash": ["dash", "dashes"],
    "barspoon": ["cuchara de bar", "cucharas de bar"],
    "fl oz": ["oz", "oz"],
    "cup": ["taza", "tazas"],
    "pint": ["pinta", "pintas"],
    "quart": ["cuarto de galón", "cuartos de galón"],
    "gal": ["galón", "galones"],
    "barrel": ["barril", "barriles"],
    "g": ["g", "g"],
    "kg": ["kg", "kg"],
    "oz (wt)": ["oz de peso", "oz de peso"],
    "lb": ["lb", "lb"],
    "each": ["pza", "pzas"],
    "dozen": ["docena", "docenas"],
    "serving": ["porción", "porciones"]
};

// What gets counted: "3 cloves garlic", "8 leaves mint". A word that isn't here stays in English
export const SPANISH_COUNTS: Record<string, [string, string]> = {
    "clove": ["diente", "dientes"],
    "leaf": ["hoja", "hojas"],
    "leave": ["hoja", "hojas"],       // "leaves", without its s
    "sprig": ["ramita", "ramitas"],
    "bunch": ["manojo", "manojos"],
    "slice": ["rebanada", "rebanadas"],
    "wedge": ["gajo", "gajos"],
    "wheel": ["rodaja", "rodajas"],
    "twist": ["twist", "twists"],
    "peel": ["cáscara", "cáscaras"],
    "piece": ["pieza", "piezas"],
    "pinch": ["pizca", "pizcas"],
    "splash": ["chorrito", "chorritos"],
    "drop": ["gota", "gotas"],
    "cube": ["cubo", "cubos"],
    "stick": ["raja", "rajas"],
    "head": ["cabeza", "cabezas"],
    "can": ["lata", "latas"],
    "bottle": ["botella", "botellas"],
    "jar": ["frasco", "frascos"],
    "bag": ["bolsa", "bolsas"],
    "box": ["caja", "cajas"]
};
