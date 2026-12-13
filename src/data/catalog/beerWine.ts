// ===== beerWine.ts =====
// The bottle catalog: beer, cider, seltzer, canned cocktails and wine.
// One per line: name | who makes it | ABV | counts as | sizes   (see spirits.ts)
//
// Beer and wine don't count as an ingredient unless a cocktail calls for it (Prosecco in a spritz).
// Wine has no ABV or vintage here: both change with the year.

import type { CatalogGroup } from "./catalog";

export const BEER: CatalogGroup[] = [
    { family: "Beer", category: "Domestic lager", sizes: "12b 12c 16c half", bottles: `
Budweiser|Anheuser-Busch|5
Bud Light|Anheuser-Busch|4.2
Bud Light Lime|Anheuser-Busch|4.2
Busch|Anheuser-Busch|4.3
Busch Light|Anheuser-Busch|4.1
Coors Banquet|Molson Coors|5
Coors Light|Molson Coors|4.2
Keystone Light|Molson Coors|4.1
Michelob Ultra|Anheuser-Busch|4.2
Michelob Ultra Pure Gold|Anheuser-Busch|3.8
Miller High Life|Molson Coors|4.6
Miller Lite|Molson Coors|4.2
Miller Genuine Draft|Molson Coors|4.6
Natural Light|Anheuser-Busch|4.1
Pabst Blue Ribbon|Pabst|
Old Milwaukee|Pabst|
Rainier|Pabst|
Lone Star|Pabst|
Narragansett Lager|Narragansett|5
Genesee Cream Ale|Genesee|5.1
Yuengling Traditional Lager|Yuengling|4.5
Yuengling Light Lager|Yuengling|
Yuengling Black & Tan|Yuengling|
Rolling Rock|Anheuser-Busch|
Landshark Lager|Anheuser-Busch|4.6
Hamm's|Molson Coors|
Shiner Bock|Spoetzl|4.4
Garage Beer Classic|Garage Beer|4
Montucky Cold Snack|Montucky|4.1` },
    { family: "Beer", category: "Import", sizes: "12b half", bottles: `
Amstel Light|Heineken|3.5
Asahi Super Dry|Asahi|
Beck's|AB InBev|
Bitburger Premium Pils|Bitburger|4.8
Birra Moretti|Heineken|4.6
Carlsberg|Carlsberg|5
Carta Blanca|Heineken|
Corona Extra|Constellation Brands|4.6|12b 12c half
Corona Light|Constellation Brands|
Corona Premier|Constellation Brands|4
Corona Familiar|Constellation Brands|4.8
Dos Equis Lager Especial|Heineken|4.2
Dos Equis Ambar|Heineken|4.7
Estrella Damm|Damm|4.6
Estrella Jalisco|Anheuser-Busch|4.5
Foster's Lager|Molson Coors||25c
Franziskaner Hefe-Weisse|Franziskaner|5
Guinness Draught|Diageo|4.2|14.9c 50L half
Guinness Extra Stout|Diageo|5.6
Guinness 0|Diageo|0|14.9c
Harp Lager|Diageo|
Heineken|Heineken|5|12b 12c half
Heineken Silver|Heineken|4
Hofbräu Original|Hofbräu München|5.1
Kirin Ichiban|Kirin|5
Krombacher Pils|Krombacher|4.8
Kronenbourg 1664|Kronenbourg|5
Kronenbourg 1664 Blanc|Kronenbourg|5
Labatt Blue|Labatt|
Labatt Blue Light|Labatt|
Modelo Especial|Constellation Brands|4.4|12b 12c half
Modelo Negra|Constellation Brands|5.4
Molson Canadian|Molson Coors|
Murphy's Irish Stout|Heineken|4
Newcastle Brown Ale|Heineken|
Pacifico Clara|Constellation Brands|4.4
Paulaner Hefe-Weizen|Paulaner|5.5
Paulaner Original Munich Lager|Paulaner|
Peroni Nastro Azzurro|Peroni|
Pilsner Urquell|Pilsner Urquell|4.4
Presidente|Cervecería Nacional Dominicana|5
Red Stripe|Red Stripe|4.7
Sapporo Premium|Sapporo|4.9
Singha|Boon Rawd|5
Smithwick's Red Ale|Diageo|4.5
Sol|Heineken|4.5
Spaten Münchner Hell|Spaten|5.2
Stella Artois|AB InBev|5|11.2b half
Tecate|Heineken|4.5|12b 12c
Tecate Light|Heineken||12c
Tiger|Heineken|5
Tsingtao|Tsingtao|
Victoria|Constellation Brands|4
Warsteiner Premium Pilsener|Warsteiner|4.8
Weihenstephaner Hefeweissbier|Weihenstephan|5.4|500b half` },
    { family: "Beer", category: "Belgian and abbey", sizes: "11.2b", bottles: `
Allagash White|Allagash|5.2|12b sixth half
Blue Moon Belgian White|Molson Coors|5.4|12b half
Chimay Blue (Grande Réserve)|Chimay|9
Chimay Red (Première)|Chimay|7
Chimay White (Cinq Cents)|Chimay|8
Delirium Tremens|Huyghe|8.5
Duvel|Duvel Moortgat|8.5
Hoegaarden|AB InBev|4.9
La Chouffe|Achouffe|8
Leffe Blonde|AB InBev|6.6
Lindemans Framboise|Lindemans|2.5|12b 750
Orval|Orval|
Ommegang Three Philosophers|Ommegang|9.7|12b
Ommegang Hennepin|Ommegang|7.7|12b
Rochefort 10|Rochefort|11.3
Saison Dupont|Dupont|6.5
St. Bernardus Abt 12|St. Bernardus|
Unibroue La Fin du Monde|Unibroue|9|12b
Unibroue Maudite|Unibroue|8|12b
Westmalle Tripel|Westmalle|9.5` },
    { family: "Beer", category: "Craft", subcategory: "IPA and pale ale", sizes: "12c 16c sixth half", bottles: `
21st Amendment Brew Free! or Die IPA|21st Amendment|
Bell's Two Hearted|Bell's|7
Bell's Hopslam|Bell's|10
Cigar City Jai Alai|Cigar City|7.5
Dale's Pale Ale|Oskar Blues|6.5
Dogfish Head 60 Minute IPA|Dogfish Head|6
Dogfish Head 90 Minute IPA|Dogfish Head|9
Elysian Space Dust|Elysian|8.2
Firestone Walker Mind Haze|Firestone Walker|6.2
Firestone Walker Union Jack|Firestone Walker|7
Founders All Day IPA|Founders|4.7
Founders Centennial IPA|Founders|7.2
Goose Island IPA|Goose Island|5.9
Harpoon IPA|Harpoon|5.9
Kona Big Wave|Kona|4.4
Lagunitas IPA|Lagunitas|6.2
Lagunitas A Little Sumpin' Sumpin'|Lagunitas|7.5
Lawson's Sip of Sunshine|Lawson's Finest Liquids|8
New Belgium Voodoo Ranger IPA|New Belgium|7
New Belgium Voodoo Ranger Imperial IPA|New Belgium|9
New Belgium Voodoo Ranger Juicy Haze|New Belgium|7.5
Odell IPA|Odell|7
Sierra Nevada Pale Ale|Sierra Nevada|5.6
Sierra Nevada Hazy Little Thing|Sierra Nevada|6.7
Sierra Nevada Torpedo Extra IPA|Sierra Nevada|7.2
Stone IPA|Stone|6.9
Stone Delicious IPA|Stone|7.7
SweetWater 420 Extra Pale Ale|SweetWater|5.7
SweetWater IPA|SweetWater|
Terrapin Hopsecutioner|Terrapin|
Three Floyds Zombie Dust|Three Floyds|6.5
Tree House Julius|Tree House|6.8
The Alchemist Heady Topper|The Alchemist|8
Wicked Weed Pernicious|Wicked Weed|7.3
Wiseacre Ananda|Wiseacre|6.1` },
    { family: "Beer", category: "Craft", subcategory: "Lager, wheat and ale", sizes: "12c 12b sixth half", bottles: `
Abita Amber|Abita|4.5
Abita Purple Haze|Abita|4.2
Alaskan Amber|Alaskan|5.3
Bell's Oberon|Bell's|5.8
Breckenridge Vanilla Porter|Breckenridge Brewery|
Brooklyn Lager|Brooklyn Brewery|5.2
Creature Comforts Tropicália|Creature Comforts|6.6
Creature Comforts Classic City Lager|Creature Comforts|4.2
Firestone Walker 805|Firestone Walker|4.7
Great Lakes Dortmunder Gold|Great Lakes|5.8
Goose Island 312 Urban Wheat|Goose Island|4.2
Leinenkugel's Summer Shandy|Leinenkugel's|4.2
Leinenkugel's Honey Weiss|Leinenkugel's|
New Belgium Fat Tire|New Belgium|5.2
Oskar Blues Mama's Little Yella Pils|Oskar Blues|4.7
Samuel Adams Boston Lager|Boston Beer|5
Samuel Adams Summer Ale|Boston Beer|5.3
Samuel Adams Octoberfest|Boston Beer|5.3
Samuel Adams Winter Lager|Boston Beer|5.6
Shock Top Belgian White|Shock Top|5.2
Sierra Nevada Oktoberfest|Sierra Nevada|
Sierra Nevada Celebration|Sierra Nevada|6.8
SweetWater Blue|SweetWater|
Victory Prima Pils|Victory|5.3
Wiseacre Tiny Bomb|Wiseacre|4.5
Yazoo Dos Perros|Yazoo|
Yazoo Gerst Amber|Yazoo|` },
    { family: "Beer", category: "Craft", subcategory: "Dark, strong and sour", sizes: "12b sixth", bottles: `
Deschutes Black Butte Porter|Deschutes|5.5
Deschutes Mirror Pond|Deschutes|5
Dogfish Head SeaQuench Ale|Dogfish Head|4.9
Founders Breakfast Stout|Founders|8.3
Founders KBS|Founders|12
Founders Porter|Founders|6.5
Goose Island Bourbon County Stout|Goose Island||16.9b
Great Lakes Edmund Fitzgerald Porter|Great Lakes|
Left Hand Milk Stout|Left Hand|6
North Coast Old Rasputin|North Coast|9
Prairie Bomb!|Prairie Artisan Ales|
Rodenbach Grand Cru|Rodenbach|6
Rogue Dead Guy Ale|Rogue|6.8
Samuel Smith's Oatmeal Stout|Samuel Smith|5|500b
Samuel Smith's Nut Brown Ale|Samuel Smith|5|500b
Schneider Aventinus|Schneider|8.2|500b
Sierra Nevada Bigfoot|Sierra Nevada|9.6
Southern Tier Pumking|Southern Tier|8.6
Young's Double Chocolate Stout|Young's|5.2|500b` },
    { family: "Beer", category: "Non-alcoholic beer", sizes: "12c", bottles: `
Athletic Run Wild IPA|Athletic Brewing|
Athletic Upside Dawn Golden|Athletic Brewing|
Athletic Free Wave Hazy IPA|Athletic Brewing|
Best Day Kölsch|Best Day Brewing|
Bitburger Drive 0.0|Bitburger|0|12b
Budweiser Zero|Anheuser-Busch|0
Clausthaler Original|Clausthaler||12b
Corona Non-Alcoholic|Constellation Brands||12b
Heineken 0.0|Heineken|0|12b 12c
Lagunitas IPNA|Lagunitas||12b
O'Doul's|Anheuser-Busch||12b 12c
Samuel Adams Just the Haze|Boston Beer|
Stella Artois 0.0|AB InBev|0|11.2b
Weihenstephaner Hefeweissbier Non-Alcoholic|Weihenstephan||500b` },
    { family: "Beer", category: "Cider", sizes: "12c 12b sixth half", bottles: `
Angry Orchard Crisp Apple|Boston Beer|5
Ace Pineapple|Ace Cider|5
Ace Perry|Ace Cider|5
Austin Eastciders Original|Austin Eastciders|5
Bold Rock Virginia Apple|Bold Rock|4.7
Downeast Original Blend|Downeast|5.1
Magners Original|Magners|4.5
Strongbow Gold Apple|Heineken|5
Stella Artois Cidre|AB InBev|4.5
Woodchuck Amber|Woodchuck|5
Schilling Excelsior|Schilling|
Golden State Mighty Dry|Golden State Cider|
Aspall Dry English Cider|Aspall||500b
Original Sin Black Widow|Original Sin|6` },
    { family: "Beer", category: "Hard seltzer and canned cocktails", sizes: "12c", bottles: `
White Claw Black Cherry|White Claw|5
White Claw Mango|White Claw|5
White Claw Natural Lime|White Claw|5
White Claw Ruby Grapefruit|White Claw|5
White Claw Raspberry|White Claw|5
White Claw Watermelon|White Claw|5
Truly Wild Berry|Boston Beer|5
Truly Strawberry Lemonade|Boston Beer|5
Truly Pineapple|Boston Beer|5
Topo Chico Hard Seltzer Strawberry Guava|Molson Coors|4.7
Topo Chico Hard Seltzer Tangy Lemon Lime|Molson Coors|4.7
High Noon Pineapple|E. & J. Gallo|4.5
High Noon Watermelon|E. & J. Gallo|4.5
High Noon Black Cherry|E. & J. Gallo|4.5
High Noon Grapefruit|E. & J. Gallo|4.5
High Noon Peach|E. & J. Gallo|4.5
High Noon Mango|E. & J. Gallo|4.5
High Noon Lime|E. & J. Gallo|4.5
High Noon Tequila Lime|E. & J. Gallo|4.5
NÜTRL Pineapple|Anheuser-Busch|4.5
NÜTRL Watermelon|Anheuser-Busch|4.5
Surfside Iced Tea + Vodka|Stateside|4.5
Surfside Lemonade + Vodka|Stateside|4.5
Sun Cruiser Iced Tea + Vodka|Boston Beer|4.5
Long Drink Traditional|The Finnish Long Drink|5.5
Long Drink Cranberry|The Finnish Long Drink|5.5
Long Drink Zero|The Finnish Long Drink|5
Ranch Water Original|Lone River|4
Cutwater Lime Margarita|Cutwater|12.5
Cutwater Vodka Mule|Cutwater|7
Cutwater Long Island Iced Tea|Cutwater|13.8
Cutwater White Russian|Cutwater|13
Twisted Tea Original|Boston Beer|5|12b 12c 24c
Twisted Tea Half & Half|Boston Beer|5
Twisted Tea Light|Boston Beer|4
Mike's Hard Lemonade|Mark Anthony Brands|5|11.2b
Smirnoff Ice Original|Diageo|4.5|11.2b
Jack Daniel's & Coca-Cola|Jack Daniel's|7
Carbliss Cranberry|Carbliss|5
Carbliss Black Raspberry|Carbliss|5
Monaco Citrus Rush|Monaco|9` }
];

export const WINE: CatalogGroup[] = [
    { family: "Wine", category: "Sparkling", countsAs: "Sparkling wine", sizes: "750", bottles: `
La Marca Prosecco|La Marca||Prosecco|750 187
Mionetto Prestige Brut Prosecco|Mionetto||Prosecco|750 187
Ruffino Prosecco|Ruffino||Prosecco|750 187
Zonin Prosecco|Zonin||Prosecco|750 187
Bisol Jeio Prosecco|Bisol||Prosecco
Adami Garbèl Prosecco|Adami||Prosecco
Nino Franco Rustico Prosecco|Nino Franco||Prosecco
Avissi Prosecco|Avissi||Prosecco
Lunetta Prosecco|Cavit||Prosecco|750 187
Riondo Prosecco|Riondo||Prosecco
Freixenet Cordon Negro Brut|Freixenet||Cava|750 187
Segura Viudas Brut Reserva|Segura Viudas||Cava
Campo Viejo Cava Brut|Campo Viejo||Cava
Poema Cava Brut|Poema||Cava
Jaume Serra Cristalino Brut|Jaume Serra||Cava
Raventós i Blanc Blanc de Blancs|Raventós i Blanc
Chandon Brut|Chandon|||750 187
Chandon Rosé|Chandon
Domaine Carneros Brut|Domaine Carneros
Domaine Ste. Michelle Brut|Domaine Ste. Michelle
Gloria Ferrer Sonoma Brut|Gloria Ferrer
Gruet Brut|Gruet
Gruet Blanc de Noirs|Gruet
J Cuvée 20|J Vineyards
Korbel Brut|Korbel|||750 187
J. Roget Brut|J. Roget
Cook's Brut|Cook's
André Brut|E. & J. Gallo
Mumm Napa Brut Prestige|Mumm Napa
Roederer Estate Brut|Roederer Estate
Schramsberg Blanc de Blancs|Schramsberg
Schramsberg Mirabelle Brut|Schramsberg
Lucien Albrecht Crémant d'Alsace Rosé|Lucien Albrecht
Veuve Ambal Crémant de Bourgogne|Veuve Ambal
Saint-Hilaire Blanquette de Limoux|Saint-Hilaire
Saracco Moscato d'Asti|Saracco||Moscato d'Asti|750 375
Vietti Moscato d'Asti|Vietti||Moscato d'Asti|750 375
Martini & Rossi Asti|Martini & Rossi||Asti|750 187
Riunite Lambrusco|Riunite||Lambrusco
Cleto Chiarli Lambrusco|Cleto Chiarli||Lambrusco` },
    { family: "Wine", category: "Champagne", countsAs: "Champagne", sizes: "750 375", bottles: `
Moët & Chandon Impérial Brut|Moët & Chandon
Moët & Chandon Rosé Impérial|Moët & Chandon
Moët & Chandon Nectar Impérial|Moët & Chandon
Veuve Clicquot Yellow Label|Veuve Clicquot
Veuve Clicquot Rosé|Veuve Clicquot
Perrier-Jouët Grand Brut|Perrier-Jouët
Perrier-Jouët Belle Epoque|Perrier-Jouët
Pol Roger Brut Réserve|Pol Roger
Piper-Heidsieck Cuvée Brut|Piper-Heidsieck
Charles Heidsieck Brut Réserve|Charles Heidsieck
Nicolas Feuillatte Réserve Exclusive Brut|Nicolas Feuillatte
Taittinger Brut La Française|Taittinger
G.H. Mumm Grand Cordon|G.H. Mumm
Bollinger Special Cuvée|Bollinger
Billecart-Salmon Brut Rosé|Billecart-Salmon
Laurent-Perrier La Cuvée|Laurent-Perrier
Ruinart Blanc de Blancs|Ruinart
Louis Roederer Collection|Louis Roederer
Louis Roederer Cristal|Louis Roederer
Dom Pérignon|Dom Pérignon
Krug Grande Cuvée|Krug
Ace of Spades Brut Gold|Armand de Brignac` },
    { family: "Wine", category: "White", subcategory: "Sauvignon Blanc", sizes: "750", bottles: `
Kim Crawford Sauvignon Blanc|Kim Crawford
Oyster Bay Sauvignon Blanc|Oyster Bay
Matua Sauvignon Blanc|Matua
Whitehaven Sauvignon Blanc|Whitehaven
Nobilo Sauvignon Blanc|Nobilo
Villa Maria Private Bin Sauvignon Blanc|Villa Maria
Cloudy Bay Sauvignon Blanc|Cloudy Bay
Craggy Range Te Muna Sauvignon Blanc|Craggy Range
Giesen Sauvignon Blanc|Giesen
Starborough Sauvignon Blanc|Starborough
Duckhorn Sauvignon Blanc|Duckhorn
Honig Sauvignon Blanc|Honig
Ferrari-Carano Fumé Blanc|Ferrari-Carano
Robert Mondavi Napa Valley Fumé Blanc|Robert Mondavi
Cakebread Sauvignon Blanc|Cakebread Cellars
Joel Gott Sauvignon Blanc|Joel Gott
Frog's Leap Sauvignon Blanc|Frog's Leap
Pascal Jolivet Sancerre|Pascal Jolivet
Henri Bourgeois Sancerre Les Baronnes|Henri Bourgeois` },
    { family: "Wine", category: "White", subcategory: "Chardonnay", sizes: "750", bottles: `
Kendall-Jackson Vintner's Reserve Chardonnay|Kendall-Jackson
La Crema Sonoma Coast Chardonnay|La Crema
Sonoma-Cutrer Russian River Ranches Chardonnay|Sonoma-Cutrer
Rombauer Carneros Chardonnay|Rombauer
Cakebread Napa Valley Chardonnay|Cakebread Cellars
Jordan Chardonnay|Jordan
Far Niente Chardonnay|Far Niente
Ferrari-Carano Chardonnay|Ferrari-Carano
Chalk Hill Sonoma Coast Chardonnay|Chalk Hill
Mer Soleil Reserve Chardonnay|Mer Soleil
Butter Chardonnay|JaM Cellars
Bread & Butter Chardonnay|Bread & Butter
Bogle Chardonnay|Bogle
Chateau Ste. Michelle Chardonnay|Chateau Ste. Michelle
Columbia Crest Grand Estates Chardonnay|Columbia Crest
Franciscan Chardonnay|Franciscan
William Hill Central Coast Chardonnay|William Hill
Woodbridge Chardonnay|Robert Mondavi|||750 1.5L
Barefoot Chardonnay|Barefoot|||750 1.5L
Sutter Home Chardonnay|Sutter Home|||750 187
Josh Cellars Chardonnay|Josh Cellars
Louis Jadot Mâcon-Villages|Louis Jadot
Louis Jadot Pouilly-Fuissé|Louis Jadot
William Fèvre Champs Royaux Chablis|William Fèvre` },
    { family: "Wine", category: "White", subcategory: "Pinot Grigio and Pinot Gris", sizes: "750", bottles: `
Santa Margherita Pinot Grigio|Santa Margherita
Cavit Pinot Grigio|Cavit|||750 1.5L 187
Ecco Domani Pinot Grigio|Ecco Domani
Ruffino Lumina Pinot Grigio|Ruffino
Maso Canali Pinot Grigio|Maso Canali
Jermann Pinot Grigio|Jermann
Alois Lageder Pinot Grigio|Alois Lageder
Terlato Friuli Pinot Grigio|Terlato
Mezzacorona Pinot Grigio|Mezzacorona
Barefoot Pinot Grigio|Barefoot|||750 1.5L
Woodbridge Pinot Grigio|Robert Mondavi|||750 1.5L
Josh Cellars Pinot Grigio|Josh Cellars
King Estate Pinot Gris|King Estate
A to Z Pinot Gris|A to Z Wineworks
Elk Cove Pinot Gris|Elk Cove` },
    { family: "Wine", category: "White", subcategory: "Riesling and other whites", sizes: "750", bottles: `
Chateau Ste. Michelle Riesling|Chateau Ste. Michelle
Chateau Ste. Michelle Eroica Riesling|Chateau Ste. Michelle
Dr. Loosen Dr. L Riesling|Dr. Loosen
Schmitt Söhne Relax Riesling|Schmitt Söhne
Dr. Konstantin Frank Dry Riesling|Dr. Konstantin Frank
Trimbach Riesling|Trimbach
Hugel Gentil|Famille Hugel
Trimbach Gewurztraminer|Trimbach
Martín Códax Albariño|Martín Códax
Burgáns Albariño|Burgáns
Paco & Lola Albariño|Paco & Lola
Broadbent Vinho Verde|Broadbent
Casal Garcia Vinho Verde|Casal Garcia
Grüner Veltliner Laurenz V. Singing|Laurenz V.
Loimer Lois Grüner Veltliner|Loimer
Conundrum White|Caymus
Dry Creek Vineyard Chenin Blanc|Dry Creek Vineyard
Pine Ridge Chenin Blanc + Viognier|Pine Ridge
Pieropan Soave Classico|Pieropan
Anselmi San Vincenzo|Anselmi
La Scolca Gavi Black Label|La Scolca
Feudi di San Gregorio Falanghina|Feudi di San Gregorio
Barefoot Moscato|Barefoot|||750 1.5L
Sutter Home Moscato|Sutter Home|||750 187
Bartenura Moscato|Bartenura
Caposaldo Moscato|Caposaldo` },
    { family: "Wine", category: "Rosé", sizes: "750", bottles: `
Whispering Angel Rosé|Château d'Esclans
Rock Angel Rosé|Château d'Esclans
The Beach by Whispering Angel|Château d'Esclans
Miraval Rosé|Miraval
Fleurs de Prairie Rosé|Fleurs de Prairie
Hampton Water Rosé|Hampton Water
AIX Rosé|AIX
Minuty M Rosé|Château Minuty
Daou Rosé|DAOU
La Crema Pinot Noir Rosé|La Crema
Gérard Bertrand Côte des Roses Rosé|Gérard Bertrand
Notorious Pink Rosé|Notorious Pink
Josh Cellars Rosé|Josh Cellars
Kim Crawford Rosé|Kim Crawford
Bieler Père et Fils Rosé|Bieler
Banfi Centine Rosé|Banfi
Beringer White Zinfandel|Beringer|||750 1.5L
Sutter Home White Zinfandel|Sutter Home|||750 1.5L 187` },
    { family: "Wine", category: "Red", subcategory: "Cabernet Sauvignon", sizes: "750", bottles: `
Caymus Napa Valley Cabernet Sauvignon|Caymus
Silver Oak Alexander Valley Cabernet Sauvignon|Silver Oak
Silver Oak Napa Valley Cabernet Sauvignon|Silver Oak
Jordan Cabernet Sauvignon|Jordan
Stag's Leap Wine Cellars Artemis|Stag's Leap Wine Cellars
Duckhorn Napa Valley Cabernet Sauvignon|Duckhorn
Faust Cabernet Sauvignon|Faust
Austin Hope Cabernet Sauvignon|Austin Hope
DAOU Cabernet Sauvignon|DAOU
Justin Cabernet Sauvignon|Justin
Louis M. Martini Sonoma Cabernet Sauvignon|Louis M. Martini
Simi Alexander Valley Cabernet Sauvignon|Simi
Beringer Knights Valley Cabernet Sauvignon|Beringer
Robert Mondavi Napa Valley Cabernet Sauvignon|Robert Mondavi
J. Lohr Seven Oaks Cabernet Sauvignon|J. Lohr
Joel Gott 815 Cabernet Sauvignon|Joel Gott
Josh Cellars Cabernet Sauvignon|Josh Cellars
Bonanza Cabernet Sauvignon|Caymus
Decoy Cabernet Sauvignon|Duckhorn
Liberty School Cabernet Sauvignon|Hope Family
Kendall-Jackson Vintner's Reserve Cabernet Sauvignon|Kendall-Jackson
Columbia Crest H3 Cabernet Sauvignon|Columbia Crest
Chateau Ste. Michelle Cabernet Sauvignon|Chateau Ste. Michelle
Hess Select Cabernet Sauvignon|The Hess Collection
Bogle Cabernet Sauvignon|Bogle
Woodbridge Cabernet Sauvignon|Robert Mondavi|||750 1.5L
Barefoot Cabernet Sauvignon|Barefoot|||750 1.5L
Sutter Home Cabernet Sauvignon|Sutter Home|||750 187
19 Crimes Cabernet Sauvignon|19 Crimes` },
    { family: "Wine", category: "Red", subcategory: "Pinot Noir", sizes: "750", bottles: `
Meiomi Pinot Noir|Meiomi
La Crema Sonoma Coast Pinot Noir|La Crema
Belle Glos Clark & Telephone Pinot Noir|Belle Glos
Belle Glos Las Alturas Pinot Noir|Belle Glos
Elouan Pinot Noir|Elouan
Erath Oregon Pinot Noir|Erath
A to Z Pinot Noir|A to Z Wineworks
Willamette Valley Vineyards Whole Cluster Pinot Noir|Willamette Valley Vineyards
Adelsheim Willamette Valley Pinot Noir|Adelsheim
Argyle Pinot Noir|Argyle
Cloudline Pinot Noir|Cloudline
Boen Pinot Noir|Böen
Mark West Pinot Noir|Mark West
Decoy Pinot Noir|Duckhorn
Goldeneye Pinot Noir|Duckhorn
Flowers Sonoma Coast Pinot Noir|Flowers
Josh Cellars Pinot Noir|Josh Cellars
Louis Jadot Bourgogne Pinot Noir|Louis Jadot` },
    { family: "Wine", category: "Red", subcategory: "Merlot, Zinfandel, Malbec and blends", sizes: "750", bottles: `
Duckhorn Napa Valley Merlot|Duckhorn
Decoy Merlot|Duckhorn
Markham Merlot|Markham
Rodney Strong Merlot|Rodney Strong
Bogle Merlot|Bogle
Barefoot Merlot|Barefoot|||750 1.5L
Seghesio Sonoma Zinfandel|Seghesio
Ridge Three Valleys Zinfandel|Ridge
Rombauer Zinfandel|Rombauer
Bogle Old Vine Zinfandel|Bogle
Seven Deadly Zins|Michael David
Catena Malbec|Bodega Catena Zapata
Alamos Malbec|Alamos
Terrazas de los Andes Reserva Malbec|Terrazas de los Andes
Trivento Reserve Malbec|Trivento
Gascón Malbec|Don Miguel Gascón
The Prisoner Red Blend|The Prisoner
Orin Swift Abstract|Orin Swift
Orin Swift Papillon|Orin Swift
Orin Swift 8 Years in the Desert|Orin Swift
Apothic Red|Apothic
Ménage à Trois Red|Ménage à Trois
19 Crimes Red Blend|19 Crimes
Conundrum Red|Caymus
Freakshow Cabernet Sauvignon|Michael David
Petite Petit|Michael David
Stags' Leap Winery Petite Sirah|Stags' Leap Winery` },
    { family: "Wine", category: "Red", subcategory: "Italy, Spain, France and beyond", sizes: "750", bottles: `
Ruffino Chianti|Ruffino
Ruffino Riserva Ducale Chianti Classico|Ruffino
Antinori Pèppoli Chianti Classico|Antinori
Antinori Tignanello|Antinori
Santa Cristina Toscana|Antinori
Castello di Monsanto Chianti Classico Riserva|Castello di Monsanto
Banfi Brunello di Montalcino|Banfi
Banfi Centine Toscana|Banfi
Masi Campofiorin|Masi
Allegrini Palazzo della Torre|Allegrini
Masi Costasera Amarone|Masi
Michele Chiarlo Barbera d'Asti Le Orme|Michele Chiarlo
Vietti Barbera d'Asti Tre Vigne|Vietti
Pio Cesare Barolo|Pio Cesare
Masciarelli Montepulciano d'Abruzzo|Masciarelli
Cantina Zaccagnini Montepulciano d'Abruzzo|Cantina Zaccagnini
Planeta La Segreta Rosso|Planeta
Stella Rosa Black|Stella Rosa
Campo Viejo Rioja Tempranillo|Campo Viejo
Marqués de Riscal Rioja Reserva|Marqués de Riscal
Marqués de Cáceres Rioja Crianza|Marqués de Cáceres
CVNE Cune Rioja Crianza|CVNE
Muga Rioja Reserva|Bodegas Muga
Juan Gil Silver Label Monastrell|Juan Gil
Georges Duboeuf Beaujolais-Villages|Georges Duboeuf
Louis Jadot Beaujolais-Villages|Louis Jadot
E. Guigal Côtes du Rhône Rouge|E. Guigal
Famille Perrin Côtes du Rhône Réserve|Famille Perrin
Penfolds Bin 389 Cabernet Shiraz|Penfolds
Penfolds Koonunga Hill Shiraz Cabernet|Penfolds
Yalumba Barossa Shiraz|Yalumba
Yellow Tail Shiraz|Yellow Tail|||750 1.5L
Mollydooker The Boxer Shiraz|Mollydooker
Concha y Toro Casillero del Diablo Cabernet Sauvignon|Concha y Toro
Montes Alpha Cabernet Sauvignon|Montes
Los Vascos Cabernet Sauvignon|Los Vascos` },
    { family: "Wine", category: "Sake", countsAs: "Sake", sizes: "720", bottles: `
Dassai 45 Junmai Daiginjo|Asahi Shuzo||Sake|720 300
Hakutsuru Draft|Hakutsuru||Sake|300
Hakutsuru Junmai Ginjo|Hakutsuru||Sake|720 300
Gekkeikan Traditional|Gekkeikan||Sake|750 1.5L
Gekkeikan Nigori|Gekkeikan||Nigori sake|300 750
Ozeki Dry|Ozeki||Sake|750 1.5L
Sho Chiku Bai Classic Junmai|Takara||Sake|750 1.5L
Sho Chiku Bai Nigori|Takara||Nigori sake|375 750
Kikusui Junmai Ginjo|Kikusui||Sake|720 300
Tozai Living Jewel Junmai|Tozai||Sake|720 300
Tozai Snow Maiden Nigori|Tozai||Nigori sake|720 300
Rihaku Dreamy Clouds|Rihaku||Nigori sake|720 300` }
];
