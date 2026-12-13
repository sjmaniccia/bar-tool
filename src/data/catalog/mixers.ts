// ===== mixers.ts =====
// The bottle catalog: sodas, mixers, juice, syrups, NA spirits, and the bar's fruit and pantry.
// One per line: name | who makes it | ABV | counts as | sizes   (see spirits.ts)

import type { CatalogGroup } from "./catalog";

export const MIXERS: CatalogGroup[] = [
    { family: "Non-alcoholic", category: "Soda and mixers", countsAs: "=", sizes: "12c bib", bottles: `
Coca-Cola|Coca-Cola||Cola|12c 2L bib
Mexican Coca-Cola|Coca-Cola||Cola|355b
Diet Coke|Coca-Cola||Diet cola|12c 2L bib
Coke Zero Sugar|Coca-Cola||Diet cola|12c 2L bib
Pepsi|PepsiCo||Cola|12c 2L bib
Diet Pepsi|PepsiCo||Diet cola|12c 2L bib
Sprite|Coca-Cola||Lemon-lime soda|12c 2L bib
Starry|PepsiCo||Lemon-lime soda|12c 2L bib
7UP|Keurig Dr Pepper||Lemon-lime soda|12c 2L bib
Dr Pepper|Keurig Dr Pepper||Dr Pepper|12c 2L bib
Barq's Root Beer|Coca-Cola||Root beer
Canada Dry Ginger Ale|Keurig Dr Pepper||Ginger ale|12c 1L 2L bib
Seagram's Ginger Ale|Coca-Cola||Ginger ale|12c 2L bib
Schweppes Ginger Ale|Schweppes||Ginger ale|12c 1L
Squirt|Keurig Dr Pepper||Grapefruit soda|12c 2L
Jarritos Toronja|Jarritos||Grapefruit soda|12.5b
Ting|Ting||Grapefruit soda|12b
Q Spectacular Grapefruit|Q Mixers||Grapefruit soda|7.5c 6.7b
Fever-Tree Sparkling Pink Grapefruit|Fever-Tree||Grapefruit soda|6.8b
Fever-Tree Premium Indian Tonic|Fever-Tree||Tonic water|6.8b 5c 500b
Fever-Tree Refreshingly Light Tonic|Fever-Tree||Tonic water|6.8b 5c 500b
Fever-Tree Mediterranean Tonic|Fever-Tree||Tonic water|6.8b 500b
Fever-Tree Elderflower Tonic|Fever-Tree||Elderflower tonic|6.8b 500b
Fever-Tree Premium Ginger Beer|Fever-Tree||Ginger beer|6.8b 5c 500b
Fever-Tree Premium Ginger Ale|Fever-Tree||Ginger ale|6.8b 500b
Fever-Tree Club Soda|Fever-Tree||Club soda|6.8b 5c 500b
Q Tonic Water|Q Mixers||Tonic water|7.5c 6.7b 500b
Q Ginger Beer|Q Mixers||Ginger beer|7.5c 6.7b 500b
Q Club Soda|Q Mixers||Club soda|7.5c 6.7b 500b
Canada Dry Tonic Water|Keurig Dr Pepper||Tonic water|1L 10b bib
Schweppes Tonic Water|Schweppes||Tonic water|1L 10b
Schweppes Club Soda|Schweppes||Club soda|1L 10b
Canada Dry Club Soda|Keurig Dr Pepper||Club soda|1L 10b
Gosling's Ginger Beer|Gosling's||Ginger beer|12c 1L
Barritt's Ginger Beer|Barritt's||Ginger beer|12c 12b
Bundaberg Ginger Beer|Bundaberg||Ginger beer|375b
Cock'n Bull Ginger Beer|Cock'n Bull||Ginger beer|12b
Reed's Extra Ginger Beer|Reed's||Ginger beer|12b
Maine Root Ginger Brew|Maine Root||Ginger beer|12b bib
Topo Chico Mineral Water|Topo Chico||Mineral water|12b 500b
San Pellegrino Sparkling Water|San Pellegrino||Mineral water|250b 500b 750 1L
San Pellegrino Aranciata Rossa|San Pellegrino||Blood orange soda|330c
San Pellegrino Limonata|San Pellegrino||Lemon soda|330c
Perrier|Perrier||Mineral water|330b 750
Acqua Panna|Acqua Panna||Still water|250b 500b 750 1L
Mountain Valley Spring Water|Mountain Valley||Still water|333b 1L
Red Bull|Red Bull||Energy drink|8.4c 12c
Red Bull Sugarfree|Red Bull||Energy drink|8.4c
Red Bull Tropical (Yellow)|Red Bull||Red Bull Tropical|8.4c
Red Bull Watermelon (Red)|Red Bull||Red Bull Watermelon|8.4c` },
    { family: "Non-alcoholic", category: "Juice and purée", countsAs: "=", sizes: "32oz", bottles: `
Ocean Spray Cranberry Juice Cocktail|Ocean Spray||Cranberry juice|32oz 64oz 1L
Ocean Spray Ruby Red Grapefruit|Ocean Spray||Grapefruit juice|64oz 1L
Dole Pineapple Juice|Dole||Pineapple juice|6c 46c
Tropicana Orange Juice|Tropicana||Orange juice|10b 52oz
Simply Orange|Simply||Orange juice|52oz
Sacramento Tomato Juice|Sacramento||Tomato juice|5.5c 46c
Campbell's Tomato Juice|Campbell's||Tomato juice|5.5c 46c
Clamato|Mott's||Clamato|32oz 64oz
Martinelli's Sparkling Cider|Martinelli's||Sparkling cider|25.4b
Perfect Purée White Peach|The Perfect Purée of Napa Valley||Peach purée|30oz
Perfect Purée Passion Fruit|The Perfect Purée of Napa Valley||Passion fruit purée|30oz
Perfect Purée Red Raspberry|The Perfect Purée of Napa Valley||Raspberry purée|30oz
Perfect Purée Strawberry|The Perfect Purée of Napa Valley||Strawberry purée|30oz
Perfect Purée Mango|The Perfect Purée of Napa Valley||Mango purée|30oz
Perfect Purée Blood Orange|The Perfect Purée of Napa Valley||Blood orange purée|30oz
Perfect Purée Prickly Pear|The Perfect Purée of Napa Valley||Prickly pear purée|30oz
Boiron Passion Fruit Purée|Les Vergers Boiron||Passion fruit purée|1kg
Boiron White Peach Purée|Les Vergers Boiron||Peach purée|1kg
Boiron Raspberry Purée|Les Vergers Boiron||Raspberry purée|1kg
Island Oasis Strawberry|Island Oasis||Strawberry purée|32oz
Island Oasis Piña Colada|Island Oasis||Piña colada mix|32oz
Island Oasis Mango|Island Oasis||Mango purée|32oz
Finest Call Strawberry Purée|American Beverage Marketers||Strawberry purée|1L
Finest Call Mango Purée|American Beverage Marketers||Mango purée|1L
Reàl Strawberry|Reàl Infused Syrups||Strawberry purée|16.9b
Reàl Passion Fruit|Reàl Infused Syrups||Passion fruit purée|16.9b
Reàl Mango|Reàl Infused Syrups||Mango purée|16.9b
Reàl Raspberry|Reàl Infused Syrups||Raspberry purée|16.9b` },
    { family: "Non-alcoholic", category: "Syrup and cocktail mix", countsAs: "=", sizes: "750 1L", bottles: `
Coco Lopez Cream of Coconut|Coco Lopez||Cream of coconut|15c
Reàl Cream of Coconut|Reàl Infused Syrups||Cream of coconut|16.9b 21b
Liber & Co. Real Grenadine|Liber & Co.||Grenadine|9.5b 17b
Liber & Co. Almond Orgeat|Liber & Co.||Orgeat|9.5b 17b
Liber & Co. Pineapple Gum|Liber & Co.||Pineapple gum syrup|9.5b 17b
Liber & Co. Demerara Gum|Liber & Co.||Demerara syrup|9.5b 17b
Liber & Co. Fiery Ginger|Liber & Co.||Ginger syrup|9.5b 17b
Liber & Co. Tropical Passionfruit|Liber & Co.||Passion fruit syrup|9.5b 17b
Liber & Co. Premium Tonic|Liber & Co.||Tonic syrup|9.5b 17b
Small Hand Foods Orgeat|Small Hand Foods||Orgeat|8.5b 17b
Small Hand Foods Pineapple Gum|Small Hand Foods||Pineapple gum syrup|8.5b 17b
Small Hand Foods Raspberry Gum|Small Hand Foods||Raspberry syrup|8.5b 17b
BG Reynolds Orgeat|BG Reynolds||Orgeat|375 750
BG Reynolds Passion Fruit|BG Reynolds||Passion fruit syrup|375 750
BG Reynolds Falernum|BG Reynolds||Falernum syrup|375 750
BG Reynolds Don's Mix|BG Reynolds||Don's mix|375 750
Giffard Orgeat|Giffard||Orgeat|1L
Giffard Grenadine|Giffard||Grenadine|1L
Monin Agave Nectar|Monin||Agave syrup|750 1L
Monin Blackberry|Monin||Blackberry syrup|750 1L
Monin Elderflower|Monin||Elderflower syrup|750
Monin Lavender|Monin||Lavender syrup|750 1L
Monin Vanilla|Monin||Vanilla syrup|750 1L
Monin Hibiscus|Monin||Hibiscus syrup|750
Monin Raspberry|Monin||Raspberry syrup|750 1L
Monin Strawberry|Monin||Strawberry syrup|750 1L
Monin Desert Pear|Monin||Prickly pear syrup|750 1L
Monin Cucumber|Monin||Cucumber syrup|750
Monin Habanero Lime|Monin||Habanero syrup|750
Torani Vanilla|Torani||Vanilla syrup|750
Torani Caramel|Torani||Caramel syrup|750
Torani Hazelnut|Torani||Hazelnut syrup|750
Torani Almond Orgeat|Torani||Orgeat|750
Torani Peach|Torani||Peach syrup|750
Rose's Grenadine|Rose's||Grenadine|12b 1L
Rose's Sweetened Lime Juice|Rose's||Lime cordial|12b 1L
Master of Mixes Grenadine|American Beverage Marketers||Grenadine|1L
Master of Mixes Margarita Mix|American Beverage Marketers||Margarita mix|1L 1.75L
Finest Call Sweet & Sour|American Beverage Marketers||Sour mix|1L
Finest Call Margarita Mix|American Beverage Marketers||Margarita mix|1L
Finest Call Bloody Mary Mix|American Beverage Marketers||Bloody Mary mix|1L
Finest Call Triple Sec Syrup|American Beverage Marketers||Triple sec syrup|1L
Jose Cuervo Classic Lime Margarita Mix|Jose Cuervo||Margarita mix|1L 1.75L
Zing Zang Bloody Mary Mix|Zing Zang||Bloody Mary mix|32oz 64oz 1.75L
Mr & Mrs T Bloody Mary Mix|Mr & Mrs T||Bloody Mary mix|1L 1.75L
Charleston Bold & Spicy Bloody Mary Mix|Charleston Mix||Bloody Mary mix|32oz
McClure's Bloody Mary Mix|McClure's||Bloody Mary mix|32oz
Demitri's Classic Bloody Mary Seasoning|Demitri's||Bloody Mary seasoning|16oz
Filthy Olive Brine|Filthy||Olive brine|32oz
Dirty Sue Olive Juice|Dirty Sue||Olive brine|375 750
Fee Brothers Fee Foam|Fee Brothers||Cocktail foamer|5oz
Ms. Better's Bitters Miraculous Foamer|Ms. Better's Bitters||Cocktail foamer|4oz
Saline Solution (20%)|||Saline|4oz` },
    { family: "Non-alcoholic", category: "Non-alcoholic spirits and aperitifs", countsAs: "=", sizes: "750 700", bottles: `
Seedlip Garden 108|Seedlip
Seedlip Grove 42|Seedlip
Seedlip Spice 94|Seedlip
Lyre's Dry London Spirit|Lyre's||NA gin
Lyre's American Malt|Lyre's||NA whiskey
Lyre's Italian Spritz|Lyre's||NA aperitivo
Lyre's Italian Orange|Lyre's||NA aperitivo
Lyre's Coffee Originale|Lyre's||NA coffee liqueur
Ritual Zero Proof Gin Alternative|Ritual||NA gin
Ritual Zero Proof Tequila Alternative|Ritual||NA tequila
Ritual Zero Proof Whiskey Alternative|Ritual||NA whiskey
Ritual Zero Proof Rum Alternative|Ritual||NA rum
Ritual Zero Proof Aperitif Alternative|Ritual||NA aperitivo
Monday Zero Alcohol Gin|Monday||NA gin
Tanqueray 0.0|Diageo||NA gin
Wilfred's Aperitif|Wilfred's||NA aperitivo
Giffard Aperitif Syrup|Giffard||NA aperitivo
Ghia Original Aperitif|Ghia||Ghia|500b
Pentire Adrift|Pentire
Martini & Rossi Floreale|Martini & Rossi||NA aperitivo
Martini & Rossi Vibrante|Martini & Rossi||NA aperitivo
Three Spirit Livener|Three Spirit|||500b
St. Agrestis Phony Negroni|St. Agrestis||Phony Negroni|200b
Freixenet 0.0 Sparkling|Freixenet||NA sparkling wine|750
Leitz Eins Zwei Zero Riesling|Leitz||NA wine|750
Giesen 0% Sauvignon Blanc|Giesen||NA wine|750` },

    // ===== Not bottles, but every bar buys them =====
    { family: "Produce", category: "Citrus and fruit", countsAs: "=", sizes: "each", bottles: `
Lemons|||Lemon
Limes|||Lime
Oranges|||Orange
Grapefruit|||Grapefruit
Blood oranges|||Blood orange
Pineapple|||Pineapple
Cucumbers|||Cucumber
Jalapeños|||Jalapeño
Strawberries|||Strawberries|1lb
Raspberries|||Raspberries|6ozw
Blackberries|||Blackberries|6ozw
Blueberries|||Blueberries|1pt
Fresh ginger|||Ginger|1lb
Celery|||Celery` },
    { family: "Produce", category: "Herbs", countsAs: "=", sizes: "bunch", bottles: `
Mint|||Mint
Basil|||Basil
Rosemary|||Rosemary
Thyme|||Thyme
Cilantro|||Cilantro
Sage|||Sage` },
    { family: "Dairy", category: "Cream and eggs", countsAs: "=", sizes: "1qt", bottles: `
Heavy cream|||Heavy cream
Half and half|||Half and half
Whole milk|||Whole milk|1gal 1qt
Oat milk|||Oat milk|32oz
Eggs|||Egg|dozen
Pasteurized egg whites|||Egg white|32oz` },
    { family: "Dry goods", category: "Garnish and pantry", countsAs: "=", sizes: "each", bottles: `
Luxardo Original Maraschino Cherries|Luxardo||Brandied cherry|400g
Filthy Black Cherries|Filthy||Brandied cherry|
Fabbri Amarena Cherries|Fabbri||Brandied cherry|600g
Maraschino cherries|||Maraschino cherry|1gal
Castelvetrano olives|||Olives|1gal
Queen olives, pimento stuffed|||Olives|1gal
Blue cheese stuffed olives|||Blue cheese olives|1gal
Cocktail onions|||Cocktail onion|16oz
Granulated sugar|||Sugar|4lb 25lb 50lb
Demerara sugar|||Demerara sugar|5lb 25lb
Sugar cubes|||Sugar cube|1lb
Honey|||Honey|5lb
Agave nectar|||Agave nectar|1gal
Kosher salt|||Salt|3lb
Tajín Clásico|Tajín||Tajín|14ozw
Worcestershire Sauce|Lea & Perrins||Worcestershire sauce|10b 1gal
Tabasco Original Red|McIlhenny||Hot sauce|5oz 12oz
Cholula Original|Cholula||Hot sauce|5oz 64oz
Prepared horseradish|||Horseradish|32oz
Celery salt|||Celery salt|1lb
Black peppercorns|||Black pepper|1lb
Cinnamon sticks|||Cinnamon stick|1lb
Nutmeg, whole|||Nutmeg|1lb
Espresso beans|||Espresso beans|5lb` }
];
