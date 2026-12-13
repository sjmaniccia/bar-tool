// ===== liqueurs.ts =====
// The bottle catalog: liqueurs, amari, vermouth and other fortified wine, and bitters.
// One bottle per line: name | who makes it | ABV | counts as | sizes   (see spirits.ts)
// Here a bottle usually counts as itself: a recipe that calls for Campari means Campari.

import type { CatalogGroup } from "./catalog";

export const LIQUEURS: CatalogGroup[] = [
    { family: "Spirits", category: "Liqueur", subcategory: "Orange", countsAs: "Orange liqueur", sizes: "750 1L", bottles: `
Cointreau|Rémy Cointreau|40
Grand Marnier Cordon Rouge|Campari Group|40
Combier Liqueur d'Orange|Combier|40
Pierre Ferrand Dry Curaçao|Maison Ferrand|40
Patrón Citrónge|Patrón|
Luxardo Triplum|Luxardo|39
Gran Gala|Stock|40
Bols Triple Sec|Lucas Bols|
Bols Blue Curaçao|Lucas Bols||Blue curaçao
DeKuyper Triple Sec|DeKuyper|15
DeKuyper Blue Curaçao|DeKuyper||Blue curaçao
Giffard Blue Curaçao|Giffard|25|Blue curaçao
Giffard Triple Sec|Giffard|
Hiram Walker Triple Sec|Hiram Walker|
Senior Curaçao of Curaçao|Senior & Co.|31
Senior Blue Curaçao|Senior & Co.|31|Blue curaçao
Solerno Blood Orange|William Grant & Sons|40|Blood orange liqueur
Clément Créole Shrubb|Clément|40
Naranja Orange Liqueur||40` },
    { family: "Spirits", category: "Liqueur", subcategory: "Coffee, chocolate and nut", countsAs: "=", sizes: "750 1L", bottles: `
Kahlúa|Pernod Ricard||Coffee liqueur
Mr Black Cold Brew|Mr Black||Coffee liqueur
St. George NOLA Coffee Liqueur|St. George Spirits|25|Coffee liqueur
Caffè Borghetti|Fratelli Branca|25|Coffee liqueur
Galliano Espresso|Lucas Bols|30|Coffee liqueur
Tia Maria|Illva Saronno|20|Coffee liqueur
Patrón XO Cafe|Patrón|35|Coffee liqueur
Grind Espresso Shot|Grind||Coffee liqueur
Tempus Fugit Crème de Cacao|Tempus Fugit|24|Crème de cacao
Giffard Crème de Cacao (White)|Giffard|25|Crème de cacao
Giffard Crème de Cacao (Brown)|Giffard|25|Crème de cacao
Bols Crème de Cacao White|Lucas Bols||Crème de cacao
DeKuyper Dark Crème de Cacao|DeKuyper||Crème de cacao
DeKuyper White Crème de Cacao|DeKuyper||Crème de cacao
Godiva Dark Chocolate Liqueur|Godiva|15|Chocolate liqueur
Mozart Dark Chocolate|Mozart|17|Chocolate liqueur
Disaronno Originale|Illva Saronno|28|Amaretto
Lazzaroni Amaretto|Lazzaroni|24|Amaretto
Luxardo Amaretto di Saschira|Luxardo|24|Amaretto
Gozio Amaretto|Gozio|24|Amaretto
DeKuyper Amaretto|DeKuyper||Amaretto
Frangelico|Campari Group|20|Hazelnut liqueur
Nocello|Toschi|24|Walnut liqueur
Nux Alpina Walnut|Haus Alpenz|30|Walnut liqueur
Tempus Fugit Crème de Noyaux|Tempus Fugit|30|Crème de noyaux
Orchard Apricot Liqueur|Rothman & Winter|24|Apricot liqueur
Orchard Peach Liqueur|Rothman & Winter|24|Peach liqueur
Orchard Pear Liqueur|Rothman & Winter|24|Pear liqueur
Orchard Cherry Liqueur|Rothman & Winter|24|Cherry liqueur` },
    { family: "Spirits", category: "Liqueur", subcategory: "Cream", countsAs: "=", sizes: "750 1L", bottles: `
Baileys Irish Cream|Diageo|17|Irish cream
Baileys Almande|Diageo||Almond cream liqueur
Carolans Irish Cream|Carolans|17|Irish cream
Five Farms Irish Cream|Five Farms|17|Irish cream
Saint Brendan's Irish Cream|Saint Brendan's|17|Irish cream
Amarula|Amarula|17|Amarula
Tippy Cow Orange Cream|Tippy Cow||
Tequila Rose|Tequila Rose|15|Strawberry cream liqueur
Buffalo Trace Bourbon Cream|Buffalo Trace|15|Bourbon cream` },
    { family: "Spirits", category: "Liqueur", subcategory: "Fruit", countsAs: "=", sizes: "750 1L", bottles: `
Luxardo Maraschino|Luxardo|32|Maraschino liqueur
Maraska Maraschino|Maraska|32|Maraschino liqueur
Leopold Bros. Maraschino|Leopold Bros.||Maraschino liqueur
Cherry Heering|Heering|24|Cherry liqueur
Luxardo Sangue Morlacco|Luxardo|30|Cherry liqueur
Chambord|Brown-Forman|16.5|Raspberry liqueur
Giffard Crème de Framboise|Giffard||Raspberry liqueur
Lejay Crème de Cassis|Lejay-Lagoute||Crème de cassis
Giffard Cassis Noir de Bourgogne|Giffard||Crème de cassis
Gabriel Boudier Crème de Cassis de Dijon|Gabriel Boudier|20|Crème de cassis
Massenez Crème de Mûre|Massenez||Blackberry liqueur
Giffard Crème de Mûre|Giffard|16|Blackberry liqueur
Giffard Banane du Brésil|Giffard|25|Banana liqueur
Tempus Fugit Crème de Banane|Tempus Fugit|26|Banana liqueur
DeKuyper Crème de Banana|DeKuyper||Banana liqueur
Giffard Abricot du Roussillon|Giffard|25|Apricot liqueur
Giffard Crème de Pêche de Vigne|Giffard|16|Peach liqueur
Giffard Crème de Pamplemousse Rose|Giffard|16|Grapefruit liqueur
Combier Pamplemousse Rose|Combier||Grapefruit liqueur
Giffard Lichi-Li|Giffard|18|Lychee liqueur
Soho Lychee|Pernod Ricard|21|Lychee liqueur
Giffard Caribbean Pineapple|Giffard|20|Pineapple liqueur
Giffard Passionfruit|Giffard||Passion fruit liqueur
Passoã|Rémy Cointreau|20|Passion fruit liqueur
Alizé Gold Passion|Alizé|16|Passion fruit liqueur
Giffard Fraise des Bois|Giffard|18|Strawberry liqueur
Giffard Rhubarbe|Giffard||Rhubarb liqueur
St. George Raspberry Liqueur|St. George Spirits|20|Raspberry liqueur
St. George Spiced Pear|St. George Spirits|20|Pear liqueur
Mathilde Poire|Maison Mathilde|18|Pear liqueur
Mathilde Pêche|Maison Mathilde|18|Peach liqueur
Midori Melon|Suntory|20|Melon liqueur
DeKuyper Peachtree Schnapps|DeKuyper||Peach schnapps
DeKuyper Pucker Sour Apple|DeKuyper|15|Sour apple liqueur
DeKuyper Watermelon Pucker|DeKuyper|15|Watermelon liqueur
DeKuyper Buttershots|DeKuyper|15|Butterscotch liqueur
DeKuyper Razzmatazz|DeKuyper||Raspberry liqueur
99 Bananas|Sazerac|49.5|Banana liqueur
Hpnotiq|Heaven Hill|17|Hpnotiq
Pama Pomegranate|Heaven Hill|17|Pomegranate liqueur
X-Rated Fusion|Campari Group|17|X-Rated Fusion
Pallini Limoncello|Pallini|26|Limoncello
Villa Massa Limoncello|Villa Massa|30|Limoncello
Limoncello di Capri|Molinari||Limoncello
Caravella Limoncello|Caravella|28|Limoncello
Fabrizia Limoncello|Fabrizia Spirits|27|Limoncello
Ancho Reyes Chile Ancho|Ancho Reyes|40|Ancho chile liqueur
Ancho Reyes Verde|Ancho Reyes|40|Poblano chile liqueur
Pimm's No. 1|Diageo|25|Pimm's No. 1` },
    { family: "Spirits", category: "Liqueur", subcategory: "Herbal and floral", countsAs: "=", sizes: "750 1L", bottles: `
Green Chartreuse|Chartreuse|55|Green Chartreuse|750 375
Yellow Chartreuse|Chartreuse|43|Yellow Chartreuse|750 375
Bénédictine D.O.M.|Bacardi|40|Bénédictine
B&B|Bacardi|40|B&B
Drambuie|William Grant & Sons|40|Drambuie
Galliano L'Autentico|Lucas Bols|42.3|Galliano
Strega|Alberti|40|Strega
Genepy des Alpes|Dolin|45|Génépy
Génépi Le Chamois|Guillaumette||Génépy
Izarra Green|Izarra||Izarra
St-Germain Elderflower|Bacardi|20|Elderflower liqueur
St. Elder|St. Elder|20|Elderflower liqueur
Giffard Fleur de Sureau|Giffard|20|Elderflower liqueur
Giffard Violette|Giffard||Crème de violette
Rothman & Winter Crème de Violette|Rothman & Winter|20|Crème de violette
Tempus Fugit Liqueur de Violettes|Tempus Fugit|22|Crème de violette
The Bitter Truth Violet Liqueur|The Bitter Truth|22|Crème de violette
Giffard Menthe-Pastille|Giffard|24|Crème de menthe
Tempus Fugit Crème de Menthe|Tempus Fugit|28|Crème de menthe
DeKuyper Green Crème de Menthe|DeKuyper||Crème de menthe
DeKuyper White Crème de Menthe|DeKuyper||Crème de menthe
Branca Menta|Fratelli Branca|28|Branca Menta
Rumple Minze|Rumple Minze|50|Peppermint schnapps
DeKuyper Peppermint Schnapps|DeKuyper||Peppermint schnapps
Goldschläger|Sazerac|43.5|Cinnamon schnapps
Dr. McGillicuddy's Mentholmint|Sazerac|24|Peppermint schnapps
Jägermeister|Mast-Jägermeister|35|Jägermeister
Jägermeister Cold Brew Coffee|Mast-Jägermeister|33|Coffee liqueur
Jägermeister Manifest|Mast-Jägermeister|38|Jägermeister
Domaine de Canton|Heaven Hill|28|Ginger liqueur
Barrow's Intense Ginger|Barrow's|22|Ginger liqueur
Giffard Ginger of the Indies|Giffard||Ginger liqueur
Bärenjäger Honey|Bärenjäger|35|Honey liqueur
Velvet Falernum|John D. Taylor's|11|Falernum
The Bitter Truth Golden Falernum|The Bitter Truth|18|Falernum
St. Elizabeth Allspice Dram|Haus Alpenz|22.5|Allspice dram
Hamilton Pimento Dram|Hamilton||Allspice dram
Licor 43|Zamora|31|Licor 43
Tuaca|Sazerac|35|Tuaca
Giffard Vanille de Madagascar|Giffard|20|Vanilla liqueur
Kalani Coffee|Kalani||Coffee liqueur
Tempus Fugit Kina L'Aéro d'Or|Tempus Fugit|18|Kina
Sambuca Romana|Sambuca Romana|42|Sambuca
Molinari Sambuca Extra|Molinari|42|Sambuca
Luxardo Sambuca dei Cesari|Luxardo|38|Sambuca
Opal Nera Black Sambuca|Opal Nera|40|Sambuca
Romana Black Sambuca|Sambuca Romana|40|Sambuca
Marie Brizard Anisette|Marie Brizard|25|Anisette
Becherovka|Jan Becher|38|Becherovka
Chareau Aloe|Chareau|25|Aloe liqueur
Italicus Rosolio di Bergamotto|Italicus|20|Bergamot liqueur` },

    // ===== Amaro and aperitivo =====
    { family: "Spirits", category: "Amaro and aperitivo", countsAs: "=", sizes: "750 1L", bottles: `
Aperol|Campari Group|11|Aperol
Campari|Campari Group|24|Campari
Cappelletti Aperitivo|Cappelletti|17|Cappelletti
Contratto Bitter|Contratto|22|Red bitter aperitivo
Contratto Aperitif|Contratto|13.5|Aperitivo
Select Aperitivo|Select|17.5|Select Aperitivo
St. George Bruto Americano|St. George Spirits|24|Red bitter aperitivo
Luxardo Bitter Rosso|Luxardo|25|Red bitter aperitivo
Luxardo Bitter Bianco|Luxardo|30|White bitter aperitivo
Luxardo Aperitivo|Luxardo|11|Aperitivo
Martini & Rossi Fiero|Martini & Rossi||Aperitivo
Meletti 1870 Bitter|Meletti|25|Red bitter aperitivo
Mommenpop Blood Orange|Mommenpop||Mommenpop Blood Orange
Forthave Red Aperitivo|Forthave Spirits|24|Red bitter aperitivo
Suze|Pernod Ricard|20|Suze
Salers Gentiane|Salers|16|Gentian aperitif
Avèze|Avèze||Gentian aperitif
Amaro Averna|Campari Group|29|Averna
Amaro Nonino Quintessentia|Nonino|35|Amaro Nonino
L'Aperitivo Nonino|Nonino|21|Aperitivo
Amaro Montenegro|Montenegro|23|Amaro Montenegro
Amaro Meletti|Meletti|32|Amaro Meletti
Amaro CioCiaro|Paolucci|30|Amaro CioCiaro
Amaro Lucano|Lucano|28|Amaro Lucano
Amaro Ramazzotti|Ramazzotti|30|Ramazzotti
Amaro Sibilla|Varnelli||Amaro Sibilla
Amaro Nardini|Nardini||Amaro Nardini
Amaro Braulio|Campari Group|21|Braulio
Amaro dell'Etna||29|Amaro dell'Etna
Amaro Abano|Luxardo|30|Amaro Abano
Amaro Angeleno|Ventura Spirits||Amaro Angeleno
Amaro Pasubio|Cappelletti|17|Amaro Pasubio
Amaro Sfumato Rabarbaro|Cappelletti|20|Sfumato
Amaro Alta Verde|Cappelletti|24|Alta Verde
Amaro dell'Erborista|Varnelli|21|Amaro dell'Erborista
Amaro Vecchio del Capo|Caffo|35|Vecchio del Capo
Cardamaro|Bosca|17|Cardamaro
Cynar|Campari Group|16.5|Cynar
Cynar 70|Campari Group|35|Cynar 70
Fernet-Branca|Fratelli Branca|39|Fernet
Fernet-Vallet|Vallet|35|Fernet
Luxardo Fernet|Luxardo||Fernet
Leopold Bros. Fernet|Leopold Bros.|40|Fernet
Angostura Amaro|Angostura|35|Angostura Amaro
Bigallet China-China|Bigallet|40|China-China
Golden Moon Amer dit Picon|Golden Moon||Amer
High Wire Southern Amaro|High Wire Distilling||Southern Amaro
Faccia Brutto Fernet Pianta|Faccia Brutto||Fernet
Faccia Brutto Aperitivo|Faccia Brutto||Aperitivo
Lo-Fi Gentian Amaro|Lo-Fi Aperitifs||Lo-Fi Gentian Amaro
Underberg|Underberg|44|Underberg|20
Unicum|Zwack|40|Unicum
Zucca Rabarbaro|Zucca||Zucca
Santa Maria al Monte||40|Santa Maria al Monte
Gran Classico Bitter|Tempus Fugit|28|Gran Classico` },

    // ===== Vermouth and fortified wine =====
    { family: "Wine", category: "Vermouth", countsAs: "Sweet vermouth", sizes: "750 1L 375", bottles: `
Carpano Antica Formula|Fratelli Branca|16.5
Carpano Classico|Fratelli Branca|16
Carpano Bianco|Fratelli Branca||Blanc vermouth
Carpano Dry|Fratelli Branca||Dry vermouth
Punt e Mes|Fratelli Branca|16|Punt e Mes
Cinzano Rosso|Cinzano|
Cinzano Extra Dry|Cinzano||Dry vermouth
Cinzano Bianco|Cinzano||Blanc vermouth
Cocchi Vermouth di Torino|Cocchi|16
Cocchi Extra Dry|Cocchi||Dry vermouth
Cocchi Dopo Teatro|Cocchi|16
Contratto Vermouth Rosso|Contratto|17
Contratto Vermouth Bianco|Contratto|18|Blanc vermouth
Dolin Rouge|Dolin|16
Dolin Dry|Dolin|17.5|Dry vermouth
Dolin Blanc|Dolin|16|Blanc vermouth
Gallo Sweet Vermouth|E. & J. Gallo|
Gallo Extra Dry Vermouth|E. & J. Gallo||Dry vermouth
La Pivón Rojo|La Pivón|15
La Quintinye Royal Rouge|La Quintinye|16.5
La Quintinye Royal Extra Dry|La Quintinye|17|Dry vermouth
Lacuesta Rojo|Martínez Lacuesta|15
Lo-Fi Sweet Vermouth|Lo-Fi Aperitifs|
Lo-Fi Dry Vermouth|Lo-Fi Aperitifs||Dry vermouth
Lustau Vermut Rojo|Lustau|15
Lustau Vermut Blanco|Lustau|15|Blanc vermouth
Martini & Rossi Rosso|Martini & Rossi|15
Martini & Rossi Extra Dry|Martini & Rossi||Dry vermouth
Martini & Rossi Bianco|Martini & Rossi|15|Blanc vermouth
Martini Riserva Speciale Rubino|Martini & Rossi|18
Martini Riserva Speciale Ambrato|Martini & Rossi|18|Blanc vermouth
Noilly Prat Extra Dry|Noilly Prat|18|Dry vermouth
Noilly Prat Rouge|Noilly Prat|16
Mancino Rosso|Mancino|16
Mancino Secco|Mancino|18|Dry vermouth
Mancino Bianco|Mancino|16|Blanc vermouth
Ransom Dry Vermouth|Ransom||Dry vermouth
Vya Sweet|Quady|
Vya Extra Dry|Quady||Dry vermouth
Yzaguirre Rojo|Yzaguirre|15
Stock Sweet Vermouth|Stock|
Stock Extra Dry Vermouth|Stock||Dry vermouth
Tribuno Sweet|Tribuno|
Tribuno Extra Dry|Tribuno||Dry vermouth` },
    { family: "Wine", category: "Aperitif wine", countsAs: "=", sizes: "750", bottles: `
Lillet Blanc|Lillet|17|Lillet Blanc
Lillet Rosé|Lillet|17|Lillet Rosé
Lillet Rouge|Lillet|17|Lillet Rouge
Cocchi Americano|Cocchi|16.5|Cocchi Americano
Cocchi Americano Rosa|Cocchi|16.5|Cocchi Americano Rosa
Cocchi Barolo Chinato|Cocchi|16.5|Barolo Chinato
Byrrh Grand Quinquina|Byrrh|18|Byrrh
Bonal Gentiane-Quina|Bonal|16|Bonal
Dubonnet Rouge|Heaven Hill||Dubonnet Rouge
Maurin Quina|Maurin|16|Maurin Quina
Pineau des Charentes Blanc|Pierre Ferrand||Pineau des Charentes
Cap Corse Blanc|L.N. Mattei|17|Cap Corse Blanc
Cap Corse Rouge|L.N. Mattei|17|Cap Corse Rouge` },
    { family: "Wine", category: "Sherry, port and Madeira", countsAs: "=", sizes: "750 375", bottles: `
Tio Pepe Fino|González Byass|15|Fino sherry
Lustau Puerto Fino|Lustau|15|Fino sherry
Lustau Jarana Fino|Lustau|15|Fino sherry
La Gitana Manzanilla|Hidalgo|15|Manzanilla sherry
Lustau Papirusa Manzanilla|Lustau|15|Manzanilla sherry
La Guita Manzanilla|La Guita|15|Manzanilla sherry
Lustau Los Arcos Amontillado|Lustau|18.5|Amontillado sherry
Lustau Don Nuño Oloroso|Lustau|20|Oloroso sherry
Lustau East India Solera|Lustau|20|Cream sherry
Harveys Bristol Cream|Harveys|17.5|Cream sherry
Lustau San Emilio Pedro Ximénez|Lustau|17|Pedro Ximénez sherry
Alvear Pedro Ximénez|Alvear||Pedro Ximénez sherry
Dry Sack Medium|Williams & Humbert||Amontillado sherry
Taylor Dry Sherry (New York)|Taylor||Dry sherry
Cockburn's Special Reserve|Cockburn's|20|Ruby port
Dow's Fine Ruby|Dow's||Ruby port
Fonseca Bin 27|Fonseca|20|Ruby port
Graham's Six Grapes|Graham's||Ruby port
Graham's 10 Year Tawny|Graham's|20|Tawny port
Sandeman Founders Reserve|Sandeman|20|Ruby port
Sandeman Fine Tawny|Sandeman||Tawny port
Taylor Fladgate 10 Year Tawny|Taylor Fladgate|20|Tawny port
Taylor Fladgate 20 Year Tawny|Taylor Fladgate|20|Tawny port
Taylor Fladgate Late Bottled Vintage|Taylor Fladgate|20|Ruby port
Warre's Otima 10 Year Tawny|Warre's|20|Tawny port
Blandy's 5 Year Verdelho|Blandy's||Madeira
Blandy's 10 Year Malmsey|Blandy's||Madeira
Broadbent Rainwater Madeira|Broadbent||Madeira
Rare Wine Co. Charleston Sercial|Rare Wine Co.||Madeira
Florio Dry Marsala|Florio|18|Marsala
Florio Sweet Marsala|Florio|18|Marsala` },

    // ===== Bitters =====
    { family: "Spirits", category: "Bitters", countsAs: "=", sizes: "4oz", bottles: `
Angostura Aromatic Bitters|Angostura|44.7|Angostura bitters|4oz 16oz
Angostura Orange Bitters|Angostura|28|Orange bitters
Angostura Cocoa Bitters|Angostura||Chocolate bitters
Peychaud's Aromatic Bitters|Sazerac|35|Peychaud's bitters|5oz 10oz
Regans' Orange Bitters No. 6|Sazerac|45|Orange bitters|5oz 10oz
Fee Brothers Old Fashion Aromatic|Fee Brothers||Aromatic bitters|5oz
Fee Brothers West Indian Orange|Fee Brothers||Orange bitters|5oz
Fee Brothers Grapefruit|Fee Brothers||Grapefruit bitters|5oz
Fee Brothers Lemon|Fee Brothers||Lemon bitters|5oz
Fee Brothers Peach|Fee Brothers||Peach bitters|5oz
Fee Brothers Mint|Fee Brothers||Mint bitters|5oz
Fee Brothers Rhubarb|Fee Brothers||Rhubarb bitters|5oz
Fee Brothers Cherry|Fee Brothers||Cherry bitters|5oz
Fee Brothers Cranberry|Fee Brothers||Cranberry bitters|5oz
Fee Brothers Plum|Fee Brothers||Plum bitters|5oz
Fee Brothers Aztec Chocolate|Fee Brothers||Chocolate bitters|5oz
Fee Brothers Black Walnut|Fee Brothers||Black walnut bitters|5oz
Fee Brothers Celery|Fee Brothers||Celery bitters|5oz
Fee Brothers Cardamom|Fee Brothers||Cardamom bitters|5oz
Bittermens Xocolatl Mole|Bittermens||Chocolate bitters|5oz
Bittermens Hopped Grapefruit|Bittermens||Grapefruit bitters|5oz
Bittermens Hellfire Habanero Shrub|Bittermens||Habanero bitters|5oz
Bittermens 'Elemakule Tiki|Bittermens||Tiki bitters|5oz
Bittermens Orange Cream Citrate|Bittermens||Orange cream bitters|5oz
Bittermens Boston Bittahs|Bittermens||Chamomile citrus bitters|5oz
The Bitter Truth Celery|The Bitter Truth||Celery bitters|200
The Bitter Truth Creole|The Bitter Truth||Creole bitters|200
The Bitter Truth Orange|The Bitter Truth||Orange bitters|200
The Bitter Truth Old Time Aromatic|The Bitter Truth||Aromatic bitters|200
The Bitter Truth Jerry Thomas|The Bitter Truth||Aromatic bitters|200
Scrappy's Cardamom|Scrappy's||Cardamom bitters|5oz
Scrappy's Chocolate|Scrappy's||Chocolate bitters|5oz
Scrappy's Grapefruit|Scrappy's||Grapefruit bitters|5oz
Scrappy's Lavender|Scrappy's||Lavender bitters|5oz
Scrappy's Firewater Habanero|Scrappy's||Habanero bitters|5oz
Scrappy's Black Lemon|Scrappy's||Lemon bitters|5oz
Scrappy's Orleans|Scrappy's||Creole bitters|5oz
Woodford Reserve Spiced Cherry Bitters|Woodford Reserve||Cherry bitters|2oz
Woodford Reserve Aromatic Bitters|Woodford Reserve||Aromatic bitters|2oz
Hella Aromatic Bitters|Hella||Aromatic bitters|5oz
Hella Smoked Chili Bitters|Hella||Chili bitters|5oz
Hella Orange Bitters|Hella||Orange bitters|5oz
Bitter End Jamaican Jerk|Bitter End||Jerk bitters|2oz` }
];
