// ===== spirits.ts =====
// The bottle catalog: vodka, gin, whiskey, rum, agave spirits and brandy.
//
// One bottle per line:   name | who makes it | ABV | counts as | sizes
//     Only the name is needed. Anything left out comes from the group above it.
//     ABV is the usual US label; left blank when it varies by batch or isn't certain.
//     "Counts as" is the ingredient recipes ask for ("Vodka"), named the way the classics name it.
// Sizes are the short codes in catalog.ts (750, 1L, 1.75L...).

import type { CatalogGroup } from "./catalog";

export const SPIRITS: CatalogGroup[] = [
    // ===== Vodka =====
    { family: "Spirits", category: "Vodka", countsAs: "Vodka", sizes: "750 1L 1.75L", bottles: `
Tito's Handmade Vodka|Fifth Generation|40
Absolut|The Absolut Company|40
Belvedere|Polmos Żyrardów|40
Boyd & Blair Potato Vodka|Pennsylvania Pure Distilleries|40
Broken Shed||40
Burnett's Vodka|Heaven Hill|40
Chopin Potato Vodka|Chopin|40
Cîroc|Diageo|40
Crystal Head||40
Deep Eddy Vodka|Deep Eddy|40
Finlandia||40
Fris||40
Grey Goose|Bacardi|40
Hangar 1 Straight Vodka|Hangar 1|40
Hanson of Sonoma Organic Vodka|Hanson of Sonoma|40
Haku|Suntory|40
Ketel One|Nolet Distillery|40
Luksusowa||40
New Amsterdam Vodka|New Amsterdam|40
Pinnacle Vodka|Pinnacle|40
Platinum 7X|Sazerac|40
Popov||40
Prairie Organic Vodka|Prairie Organic Spirits|40
Reyka|William Grant & Sons|40
Skyy|Campari Group|40
Smirnoff No. 21|Diageo|40
Sobieski||40
St. George All Purpose Vodka|St. George Spirits|40
Stolichnaya (Stoli)|Stoli Group|40
Svedka||40
Three Olives Vodka|Proximo|40
Wheatley|Buffalo Trace|41
Western Son Vodka|Western Son|40
Wódka|Polmos|40
Żubrówka Bison Grass|Polmos Białystok|40|Bison grass vodka` },
    { family: "Spirits", category: "Vodka", subcategory: "Flavored", countsAs: "=", sizes: "750 1L", bottles: `
Absolut Citron|The Absolut Company|40|Citrus vodka
Absolut Mandrin|The Absolut Company|40
Absolut Peppar|The Absolut Company|40
Absolut Vanilia|The Absolut Company|40|Vanilla vodka
Deep Eddy Lemon|Deep Eddy|35
Deep Eddy Ruby Red|Deep Eddy|35
Deep Eddy Sweet Tea|Deep Eddy|35
Grey Goose Le Citron|Bacardi|40|Citrus vodka
Grey Goose L'Orange|Bacardi|40
Hangar 1 Buddha's Hand Citron|Hangar 1|40|Citrus vodka
Hanson of Sonoma Cucumber|Hanson of Sonoma|40
Hanson of Sonoma Habanero|Hanson of Sonoma|40
Ketel One Citroen|Nolet Distillery|40|Citrus vodka
Ketel One Botanical Cucumber & Mint|Nolet Distillery|30
Ketel One Botanical Grapefruit & Rose|Nolet Distillery|30
Ketel One Botanical Peach & Orange Blossom|Nolet Distillery|30
New Amsterdam Pineapple|New Amsterdam|35
Pinnacle Whipped|Pinnacle
Smirnoff Blueberry|Diageo
Smirnoff Citrus|Diageo||Citrus vodka
Smirnoff Raspberry|Diageo||Raspberry vodka
Smirnoff Vanilla|Diageo||Vanilla vodka
St. George California Citrus|St. George Spirits|40|Citrus vodka
St. George Green Chile Vodka|St. George Spirits|40
Stoli Blueberi|Stoli Group|37.5
Stoli Razberi|Stoli Group|37.5|Raspberry vodka
Stoli Vanil|Stoli Group|37.5|Vanilla vodka
Western Son Blueberry|Western Son|30` },

    // ===== Gin =====
    { family: "Spirits", category: "Gin", subcategory: "London dry", countsAs: "London dry gin", sizes: "750 1L 1.75L", bottles: `
Beefeater|Pernod Ricard
Bombay Dry|Bacardi|43
Bombay Sapphire|Bacardi|47
Boodles||45.2
Broker's||47
Burnett's Gin|Heaven Hill|40
City of London Dry Gin||41.3
Ford's Gin|Brown-Forman|45
Gordon's London Dry|Diageo|40
New Amsterdam Gin|New Amsterdam|40
No. 3 London Dry|Berry Bros. & Rudd|46
Plymouth Gin|Plymouth|41.2
Seagram's Extra Dry|Pernod Ricard|40
Sipsmith London Dry|Sipsmith|41.6
Tanqueray|Diageo|47.3
Tanqueray No. Ten|Diageo|47.3
Sipsmith V.J.O.P.|Sipsmith|57.7
Hayman's London Dry|Hayman's|41.2` },
    { family: "Spirits", category: "Gin", subcategory: "Contemporary", countsAs: "Gin", sizes: "750 1L", bottles: `
Aviation American Gin|Aviation|42
Barr Hill Gin|Caledonia Spirits|45
Bluecoat American Dry|Philadelphia Distilling|47
The Botanist|Bruichladdich|46
Brockmans||40
Bulldog|Campari Group|40
Citadelle|Maison Ferrand|44
Condesa Clásica|Condesa
Conniption American Dry|Durham Distillery|44
Death's Door Gin||47
Drumshanbo Gunpowder Irish Gin|The Shed Distillery|43
Empress 1908 Indigo Gin|Victoria Distillers|42.5
Glendalough Wild Botanical Gin|Glendalough|41
Gray Whale Gin||43
Greenhook Ginsmiths American Dry|Greenhook Ginsmiths|47
Hendrick's|William Grant & Sons|44
Junipero|Hotaling & Co.|49.3
Ki No Bi Kyoto Dry|The Kyoto Distillery|45.7
Leopold's American Small Batch Gin|Leopold Bros.|40
Malfy Originale|Malfy|41
Malfy Con Limone|Malfy|41
Malfy Gin Rosa|Malfy|41
Malfy Con Arancia|Malfy|41
Monkey 47|Black Forest Distillers|47
Nikka Coffey Gin|Nikka|47
Nolet's Silver|Nolet Distillery|47.6
Roku|Suntory|43
Scapegrace Classic||42.2
Spring44 Gin||44
St. George Botanivore|St. George Spirits|45
St. George Dry Rye Gin|St. George Spirits|45
St. George Terroir|St. George Spirits|45
Uncle Val's Botanical|3 Badge Beverage|45
Tanqueray Rangpur|Diageo|41.3
Four Pillars Rare Dry|Four Pillars|41.8
Four Pillars Bloody Shiraz|Four Pillars|37.8
Gin Mare||42.7
Procera Blue Dot|Procera|44` },
    { family: "Spirits", category: "Gin", subcategory: "Old Tom, navy strength and genever", countsAs: "=", sizes: "750 1L", bottles: `
Hayman's Old Tom|Hayman's||Old Tom gin
Ransom Old Tom|Ransom|44|Old Tom gin
Barr Hill Tom Cat|Caledonia Spirits|43|Barrel-aged gin
Hayman's Royal Dock|Hayman's|57|Navy strength gin
Leopold's Navy Strength|Leopold Bros.|57|Navy strength gin
New York Distilling Perry's Tot|New York Distilling Co.|57|Navy strength gin
Plymouth Navy Strength|Plymouth|57|Navy strength gin
Hayman's Sloe Gin|Hayman's|26|Sloe gin
Plymouth Sloe Gin|Plymouth|26|Sloe gin
Sipsmith Sloe Gin|Sipsmith|29|Sloe gin
Bols Genever|Lucas Bols|42|Genever
Old Duff Genever|Old Duff|40|Genever` },

    // ===== American whiskey =====
    { family: "Spirits", category: "Whiskey", subcategory: "Bourbon", countsAs: "Bourbon", sizes: "750 1L", bottles: `
1792 Small Batch|Barton 1792|46.85
1792 Full Proof|Barton 1792|62.5
1792 Single Barrel|Barton 1792|49.3
Angel's Envy Port Finish|Louisville Distilling Co.|43.3
Baker's 7 Year|Jim Beam|53.5
Barrell Bourbon|Barrell Craft Spirits
Basil Hayden|Jim Beam|40
Bardstown Origin Series Bourbon|Bardstown Bourbon Co.|48
Benchmark Old No. 8|Buffalo Trace|40
Blade and Bow|Stitzel-Weller|45.5
Blanton's Single Barrel|Buffalo Trace|46.5
Booker's|Jim Beam
Bowman Brothers|A. Smith Bowman|45
Breckenridge Bourbon|Breckenridge Distillery|43
Buffalo Trace|Buffalo Trace|45
Bulleit Bourbon|Diageo|45
Chattanooga Whiskey 91|Chattanooga Whiskey|45.5
Chattanooga Whiskey Cask 111|Chattanooga Whiskey|55.5
Colonel E.H. Taylor Small Batch|Buffalo Trace|50
Eagle Rare 10 Year|Buffalo Trace
Early Times Bottled-in-Bond|Barton 1792|50
Elijah Craig Small Batch|Heaven Hill|47
Elijah Craig Barrel Proof|Heaven Hill
Evan Williams Black|Heaven Hill|43
Evan Williams Bottled-in-Bond|Heaven Hill|50
Evan Williams Single Barrel|Heaven Hill|43.3
Ezra Brooks 90|Lux Row|45
Four Roses Bourbon|Four Roses|40
Four Roses Small Batch|Four Roses|45
Four Roses Small Batch Select|Four Roses|52
Four Roses Single Barrel|Four Roses|50
Garrison Brothers Small Batch|Garrison Brothers|47
Green River Bourbon|Green River Distilling|45
Heaven's Door Tennessee Bourbon|Heaven's Door
Henry McKenna 10 Year|Heaven Hill|50
High West Bourbon|High West|46
Hudson Bright Lights, Big Bourbon|Tuthilltown|46
Jefferson's Very Small Batch|Jefferson's|41.15
Jefferson's Reserve|Jefferson's|45.1
Jefferson's Ocean|Jefferson's|45
Jim Beam White Label|Jim Beam|40
Jim Beam Black|Jim Beam|43
Jim Beam Bonded|Jim Beam|50
Kentucky Tavern|Barton 1792|40
Knob Creek 9 Year|Jim Beam|50
Knob Creek Single Barrel|Jim Beam|60
Larceny Small Batch|Heaven Hill|46
Legent|Suntory|47
Maker's Mark|Maker's Mark|45
Maker's Mark 46|Maker's Mark|47
Maker's Mark Cask Strength|Maker's Mark
Michter's US*1 Bourbon|Michter's|45.7
New Riff Bottled-in-Bond Bourbon|New Riff|50
Noah's Mill|Willett|57.15
Old Crow|Jim Beam|40
Old Ezra 7 Year|Lux Row|58.5
Old Fitzgerald Bottled-in-Bond|Heaven Hill|50
Old Forester 86|Brown-Forman|43
Old Forester 100 Signature|Brown-Forman|50
Old Forester 1870|Brown-Forman|45
Old Forester 1897|Brown-Forman|50
Old Forester 1910|Brown-Forman|46.5
Old Forester 1920|Brown-Forman|57.5
Old Grand-Dad 80|Jim Beam|40
Old Grand-Dad Bonded|Jim Beam|50
Old Grand-Dad 114|Jim Beam|57
Old Tub|Jim Beam|50
Peerless Small Batch Bourbon|Kentucky Peerless
Pinhook Bourbon|Pinhook
Rabbit Hole Cavehill|Rabbit Hole|47.5
Rabbit Hole Dareringer|Rabbit Hole|46.5
Rebel 100|Lux Row|50
Redemption Bourbon|Redemption|44
Rowan's Creek|Willett|50.05
Russell's Reserve 10 Year|Wild Turkey|45
Russell's Reserve Single Barrel|Wild Turkey|55
Smoke Wagon Straight Bourbon|Nevada H&C
Stagg|Buffalo Trace
Still Austin The Musician|Still Austin|49.2
Very Old Barton 100|Barton 1792|50
Weller Special Reserve|Buffalo Trace|45
Weller Antique 107|Buffalo Trace|53.5
Wild Turkey 81|Wild Turkey|40.5
Wild Turkey 101|Wild Turkey|50.5
Wild Turkey Rare Breed|Wild Turkey|58.4
Wilderness Trail Small Batch|Wilderness Trail|50
Willett Pot Still Reserve|Willett|47
Woodford Reserve|Brown-Forman|45.2
Woodford Reserve Double Oaked|Brown-Forman|45.2
Woodinville Straight Bourbon|Woodinville Whiskey Co.|45
Wyoming Whiskey Small Batch|Wyoming Whiskey|44
Yellowstone Select|Limestone Branch|46.5` },
    { family: "Spirits", category: "Whiskey", subcategory: "Rye", countsAs: "Rye whiskey", sizes: "750 1L", bottles: `
Angel's Envy Rye|Louisville Distilling Co.|50
Basil Hayden Dark Rye|Jim Beam|40
Bulleit Rye|Diageo|45
Dad's Hat Pennsylvania Rye|Mountain Laurel Spirits|45
Elijah Craig Straight Rye|Heaven Hill|47
George Dickel Rye|George Dickel|45
High West Double Rye|High West|46
High West Rendezvous Rye|High West|46
Jack Daniel's Rye|Jack Daniel's|45
James E. Pepper 1776 Rye|James E. Pepper|50
Jim Beam Rye|Jim Beam
Knob Creek Rye|Jim Beam|50
Leopold Bros. Maryland-Style Rye|Leopold Bros.|43
Michter's US*1 Rye|Michter's|42.4
New Riff Bottled-in-Bond Rye|New Riff|50
Old Forester Rye|Brown-Forman|50
Old Overholt Bonded|Jim Beam|50
Old Overholt|Jim Beam
Peerless Small Batch Rye|Kentucky Peerless
Pikesville|Heaven Hill|55
Ragtime Rye|New York Distilling Co.|45.2
Redemption Rye|Redemption|46
Rittenhouse Bottled-in-Bond|Heaven Hill|50
Russell's Reserve 6 Year Rye|Wild Turkey|45
Sagamore Spirit Rye|Sagamore Spirit|41.5
Sazerac Rye|Buffalo Trace|45
Templeton Rye 4 Year|Templeton|40
WhistlePig 10 Year|WhistlePig|50
WhistlePig PiggyBack|WhistlePig|48.28
Wild Turkey 101 Rye|Wild Turkey|50.5
Wild Turkey Rye 81|Wild Turkey|40.5
Wilderness Trail Rye|Wilderness Trail
Willett Family Estate Rye|Willett
Woodford Reserve Rye|Brown-Forman|45.2
Woodinville 100% Rye|Woodinville Whiskey Co.|45` },
    { family: "Spirits", category: "Whiskey", subcategory: "Tennessee", countsAs: "Tennessee whiskey", sizes: "750 1L 1.75L", bottles: `
Jack Daniel's Old No. 7|Jack Daniel's|40
Gentleman Jack|Jack Daniel's|40
Jack Daniel's Single Barrel Select|Jack Daniel's|47
Jack Daniel's Bonded|Jack Daniel's|50
Jack Daniel's Triple Mash|Jack Daniel's|50
Jack Daniel's 10 Year|Jack Daniel's|48.5
George Dickel No. 8|George Dickel|40
George Dickel No. 12|George Dickel|45
George Dickel Bottled-in-Bond|George Dickel|50
Nelson's Green Brier Tennessee Whiskey|Nelson's Green Brier|45.5
Uncle Nearest 1884|Uncle Nearest|46.5
Uncle Nearest 1856|Uncle Nearest|50` },
    { family: "Spirits", category: "Whiskey", subcategory: "American single malt and blends", countsAs: "American whiskey", sizes: "750 1L", bottles: `
Balcones Texas Single Malt|Balcones|53
Balcones Baby Blue|Balcones|46
High West Campfire|High West|46
Michter's US*1 American Whiskey|Michter's|41.7
Seagram's 7 Crown|Diageo|40
Stranahan's Original|Stranahan's|47
Westland American Oak|Westland|46
Westward American Single Malt|Westward|45
Bernheim Original Wheat Whiskey|Heaven Hill|45
Mellow Corn|Heaven Hill|50|Corn whiskey` },
    { family: "Spirits", category: "Whiskey", subcategory: "Flavored", countsAs: "=", sizes: "750 1L 50", bottles: `
Fireball Cinnamon Whisky|Sazerac|33
Jack Daniel's Tennessee Honey|Jack Daniel's|35
Jack Daniel's Tennessee Fire|Jack Daniel's|35
Jack Daniel's Tennessee Apple|Jack Daniel's|35
Crown Royal Regal Apple|Crown Royal|35
Crown Royal Peach|Crown Royal|35
Crown Royal Vanilla|Crown Royal|35
Crown Royal Blackberry|Crown Royal|35
Jim Beam Apple|Jim Beam|
Jim Beam Honey|Jim Beam|
Wild Turkey American Honey|Wild Turkey|35.5
Skrewball Peanut Butter Whiskey|Skrewball|35|Peanut butter whiskey|750 1L 50
Southern Comfort 80|Sazerac|40|Southern Comfort
Southern Comfort 70|Sazerac|35|Southern Comfort
Ole Smoky Apple Pie Moonshine|Ole Smoky|20
Ole Smoky Salty Caramel|Ole Smoky|30
Ole Smoky Peanut Butter Whiskey|Ole Smoky|30|Peanut butter whiskey` },

    // ===== Whiskey from elsewhere =====
    { family: "Spirits", category: "Whiskey", subcategory: "Irish", countsAs: "Irish whiskey", sizes: "750 1L", bottles: `
Bushmills Original|Bushmills|40
Bushmills Black Bush|Bushmills|40
Bushmills 10 Year Single Malt|Bushmills|40
Connemara Peated|Kilbeggan|40
The Dead Rabbit Irish Whiskey|The Dead Rabbit|44
Glendalough Double Barrel|Glendalough|42
Green Spot|Midleton|40
Yellow Spot 12 Year|Midleton|46
Jameson|Midleton|40
Jameson Black Barrel|Midleton|40
Jameson Caskmates Stout Edition|Midleton|40
Jameson Orange|Midleton|30|Orange Irish whiskey
Kilbeggan|Kilbeggan|40
Knappogue Castle 12 Year|Knappogue Castle|43
Paddy's|Sazerac|40
Powers Gold Label|Midleton|43.2
Powers John's Lane 12 Year|Midleton|46
Proper No. Twelve|Proximo|40
Redbreast 12 Year|Midleton|40
Redbreast 15 Year|Midleton|46
Redbreast Lustau Edition|Midleton|46
Roe & Co|Diageo|45
Slane|Brown-Forman|40
Teeling Small Batch|Teeling|46
Teeling Single Grain|Teeling|46
Teeling Single Malt|Teeling|46
Tullamore D.E.W.|William Grant & Sons|40
Writers' Tears Copper Pot|Walsh Whiskey|40` },
    { family: "Spirits", category: "Whiskey", subcategory: "Blended Scotch", countsAs: "Blended Scotch", sizes: "750 1L", bottles: `
Ballantine's Finest|Pernod Ricard|40
Buchanan's DeLuxe 12 Year|Diageo|40
Chivas Regal 12 Year|Pernod Ricard|40
Chivas Regal 18 Year|Pernod Ricard|40
Clan MacGregor|William Grant & Sons|40
Compass Box Artist Blend|Compass Box|43
Compass Box Hedonism|Compass Box|43
Compass Box Orchard House|Compass Box|46
Cutty Sark||40
Dewar's White Label|Dewar's|40
Dewar's 12 Year|Dewar's|40
The Famous Grouse|Edrington|40
Famous Grouse Smoky Black|Edrington|40
Grant's Triple Wood|William Grant & Sons|40
J&B Rare|Diageo|40
Johnnie Walker Red Label|Johnnie Walker|40
Johnnie Walker Black Label|Johnnie Walker|40
Johnnie Walker Double Black|Johnnie Walker|40
Johnnie Walker Green Label|Johnnie Walker|43
Johnnie Walker Gold Label Reserve|Johnnie Walker|40
Johnnie Walker Blue Label|Johnnie Walker|40
Monkey Shoulder|William Grant & Sons|43
Pig's Nose||40
Sheep Dip||40
Teacher's Highland Cream|Suntory` },
    { family: "Spirits", category: "Whiskey", subcategory: "Single malt Scotch", countsAs: "Single malt Scotch", sizes: "750", bottles: `
Aberfeldy 12 Year|Aberfeldy|40
Aberlour 12 Year|Aberlour|40
Aberlour A'Bunadh|Aberlour
Ardbeg 10 Year|Ardbeg|46|Islay Scotch
Ardbeg Uigeadail|Ardbeg|54.2|Islay Scotch
Ardbeg Corryvreckan|Ardbeg|57.1|Islay Scotch
Ardbeg Wee Beastie|Ardbeg|47.4|Islay Scotch
Auchentoshan American Oak|Auchentoshan|40
Auchentoshan Three Wood|Auchentoshan|43
Balvenie DoubleWood 12 Year|The Balvenie|43
Balvenie Caribbean Cask 14 Year|The Balvenie|43
Balvenie PortWood 21 Year|The Balvenie|43
BenRiach The Original Ten|BenRiach|43
Bowmore 12 Year|Bowmore|40|Islay Scotch
Bowmore 15 Year|Bowmore|43|Islay Scotch
Bruichladdich The Classic Laddie|Bruichladdich|50|Islay Scotch
Port Charlotte 10 Year|Bruichladdich|50|Islay Scotch
Bunnahabhain 12 Year|Bunnahabhain|46.3|Islay Scotch
Caol Ila 12 Year|Caol Ila|43|Islay Scotch
Cardhu 12 Year|Cardhu|40
Clynelish 14 Year|Clynelish|46
Cragganmore 12 Year|Cragganmore|40
Dalmore 12 Year|The Dalmore|40
Dalmore 15 Year|The Dalmore|40
Dalwhinnie 15 Year|Dalwhinnie|43
Deanston 12 Year|Deanston|46.3
GlenDronach 12 Year|GlenDronach|43
Glenfarclas 12 Year|Glenfarclas|43
Glenfarclas 105|Glenfarclas|60
Glenfiddich 12 Year|Glenfiddich|40
Glenfiddich 14 Year Bourbon Barrel Reserve|Glenfiddich|43
Glenfiddich 15 Year Solera|Glenfiddich|40
Glenfiddich 18 Year|Glenfiddich|40
Glenkinchie 12 Year|Glenkinchie|43
Glenlivet 12 Year|The Glenlivet|40
Glenlivet Founder's Reserve|The Glenlivet|40
Glenlivet 14 Year|The Glenlivet|40
Glenlivet 15 Year French Oak|The Glenlivet|40
Glenlivet 18 Year|The Glenlivet
Glenmorangie Original|Glenmorangie
Glenmorangie Lasanta|Glenmorangie|43
Glenmorangie Quinta Ruban|Glenmorangie|46
Glenmorangie Nectar d'Or|Glenmorangie|46
Glenrothes 12 Year|The Glenrothes|40
Highland Park 12 Year|Highland Park|43
Highland Park 18 Year|Highland Park|43
Jura 10 Year|Jura|40
Kilchoman Machir Bay|Kilchoman|46|Islay Scotch
Kilchoman Sanaig|Kilchoman|46|Islay Scotch
Lagavulin 8 Year|Lagavulin|48|Islay Scotch
Lagavulin 16 Year|Lagavulin|43|Islay Scotch
Laphroaig 10 Year|Laphroaig|43|Islay Scotch
Laphroaig Quarter Cask|Laphroaig|48|Islay Scotch
Macallan 12 Year Sherry Oak|The Macallan|43
Macallan 12 Year Double Cask|The Macallan|43
Macallan 15 Year Double Cask|The Macallan|43
Macallan 18 Year Sherry Oak|The Macallan|43
Mortlach 12 Year|Mortlach|43.4
Oban 14 Year|Oban|43
Oban Little Bay|Oban|43
Old Pulteney 12 Year|Old Pulteney
Singleton of Glendullan 12 Year|The Singleton|40
Springbank 10 Year|Springbank|46
Talisker 10 Year|Talisker|45.8
Talisker Storm|Talisker|45.8
Tobermory 12 Year|Tobermory|46.3` },
    { family: "Spirits", category: "Whiskey", subcategory: "Japanese", countsAs: "Japanese whisky", sizes: "750", bottles: `
Suntory Toki|Suntory|43
Hibiki Japanese Harmony|Suntory|43
Yamazaki 12 Year|Suntory|43
Hakushu 12 Year|Suntory|43
Nikka From the Barrel|Nikka|51.4
Nikka Coffey Grain|Nikka|45
Nikka Coffey Malt|Nikka|45
Nikka Days|Nikka|40
Nikka Taketsuru Pure Malt|Nikka|43
Yoichi Single Malt|Nikka|45
Miyagikyo Single Malt|Nikka|45
Ichiro's Malt & Grain|Chichibu|46.5
Iwai 45|Mars Shinshu|45
Iwai Tradition|Mars Shinshu|40
Akashi White Oak|Eigashima|40
Kaiyo Mizunara Oak|Kaiyo|43` },
    { family: "Spirits", category: "Whiskey", subcategory: "Canadian", countsAs: "Canadian whisky", sizes: "750 1L 1.75L", bottles: `
Black Velvet|Heaven Hill|40
Canadian Club 1858|Suntory|40
Canadian Mist|Sazerac|40
Crown Royal|Crown Royal|40
Crown Royal Black|Crown Royal|45
Crown Royal Northern Harvest Rye|Crown Royal|45
Crown Royal XO|Crown Royal|40
Forty Creek Barrel Select|Campari Group|40
Lot No. 40 Rye|Corby|43
Pendleton|Proximo|40
Pendleton 1910 Rye|Proximo|40
Pike Creek 10 Year|Corby
Rich & Rare|Sazerac|40
Seagram's VO|Sazerac|40
Windsor Canadian||40` },
    { family: "Spirits", category: "Whiskey", subcategory: "World", countsAs: "World whisky", sizes: "750", bottles: `
Amrut Fusion|Amrut|50
Amrut Indian Single Malt|Amrut|46
Paul John Brilliance|Paul John|46
Indri Trini|Indri|46
Kavalan Classic|Kavalan|40
Kavalan Concertmaster Port Cask|Kavalan|40
Penderyn Madeira Finish|Penderyn|46
Starward Nova|Starward|41
Starward Two-Fold|Starward|40` },

    // ===== Rum and cane =====
    { family: "Spirits", category: "Rum", subcategory: "White", countsAs: "White rum", sizes: "750 1L 1.75L", bottles: `
Bacardi Superior|Bacardi|40
Banks 5 Island|Banks|43
Cana Brava Blanca|The 86 Co.|43
Captain Morgan White|Diageo|40
Copalli White Rum|Copal Tree Distillery|42
Cruzan Light|Cruzan|40
Denizen Aged White|Denizen|40
Diplomático Planas|Diplomático|47
Don Q Cristal|Destilería Serrallés|40
El Dorado 3 Year|Demerara Distillers|40
Flor de Caña 4 Extra Seco|Flor de Caña|40
Havana Club Añejo Blanco (US)|Bacardi|40
Mount Gay Silver|Mount Gay|40
Myers's Platinum|Sazerac|40
Planteray 3 Stars|Maison Ferrand (was Plantation)|41.2
Probitas|Foursquare & Hampden|47
Ron Matusalem Platino|Matusalem|40
Rhum Barbancourt White|Barbancourt|43
Ten To One White|Ten To One|45` },
    { family: "Spirits", category: "Rum", subcategory: "Aged", countsAs: "Aged rum", sizes: "750 1L", bottles: `
Angostura 1919|Angostura|40
Angostura 7 Year|Angostura|40
Appleton Estate Signature|Appleton Estate|40
Appleton Estate 8 Year Reserve|Appleton Estate|43
Appleton Estate 12 Year Rare Casks|Appleton Estate|43
Bacardi Gold|Bacardi|40
Bacardi Añejo Cuatro|Bacardi|40
Bacardi Reserva Ocho|Bacardi|40
Banks 7 Golden Age|Banks|43
Bayou Reserve|Bayou Rum|40
Brugal Añejo|Brugal|40
Brugal 1888|Brugal|40
Bumbu Original|Bumbu|35
Cruzan Single Barrel|Cruzan|40
Dictador 12 Year|Dictador|40
Diplomático Mantuano|Diplomático|40
Diplomático Reserva Exclusiva|Diplomático|40
Don Papa||40
Don Q Gold|Destilería Serrallés|40
Doorly's XO|Foursquare|43
Doorly's 12 Year|Foursquare|43
El Dorado 5 Year|Demerara Distillers|40
El Dorado 8 Year|Demerara Distillers|40
El Dorado 12 Year|Demerara Distillers|40
El Dorado 15 Year|Demerara Distillers|43
Flor de Caña 7 Year|Flor de Caña|40
Flor de Caña 12 Year|Flor de Caña|40
Flor de Caña 18 Year|Flor de Caña|40
Hamilton 86 Demerara|Hamilton|43|Demerara rum
Mount Gay Eclipse|Mount Gay|40
Mount Gay Black Barrel|Mount Gay|43
Mount Gay XO|Mount Gay|43
Papa's Pilar Blonde|Papa's Pilar|42
Planteray Barbados 5 Year|Maison Ferrand (was Plantation)|40
Planteray Xaymaca Special Dry|Maison Ferrand (was Plantation)|43|Jamaican rum
Planteray Stiggins' Fancy Pineapple|Maison Ferrand (was Plantation)|40|Pineapple rum
Planteray Cut & Dry Coconut|Maison Ferrand (was Plantation)|40|Coconut rum
Privateer New England Reserve|Privateer
Pyrat XO Reserve|Patrón Spirits|40
Rhum Barbancourt 8 Year 5 Star|Barbancourt|43
Rhum Barbancourt 4 Year 3 Star|Barbancourt|43
Richland Single Estate Rum|Richland|43
Ron Abuelo 7 Year|Varela Hermanos|40
Ron Abuelo 12 Year|Varela Hermanos|40
Ron del Barrilito 3 Star|Ron del Barrilito|43
Santa Teresa 1796|Santa Teresa|40
Smith & Cross|Hayman Distillers|57|Jamaican rum
Ten To One Caribbean Dark|Ten To One|40
Worthy Park Single Estate Reserve|Worthy Park|45|Jamaican rum
Ron Zacapa 23|Zacapa|40` },
    { family: "Spirits", category: "Rum", subcategory: "Dark, spiced and overproof", countsAs: "=", sizes: "750 1L", bottles: `
Coruba Dark|Coruba|40|Dark rum
Cruzan Black Strap|Cruzan|40|Blackstrap rum
Gosling's Black Seal|Gosling's|40|Dark rum
Hamilton 151 Demerara|Hamilton|75.5|Overproof rum
Hamilton Jamaican Pot Still Black|Hamilton|46.5|Dark rum
Myers's Original Dark|Sazerac|40|Dark rum
Papa's Pilar Dark|Papa's Pilar|43|Dark rum
Planteray Original Dark|Maison Ferrand (was Plantation)|40|Dark rum
Planteray O.F.T.D.|Maison Ferrand (was Plantation)|69|Overproof rum
Don Q 151|Destilería Serrallés|75.5|Overproof rum
Goslings 151|Gosling's|75.5|Overproof rum
Wray & Nephew White Overproof|J. Wray & Nephew|63|White overproof rum
Rum Fire White Overproof|Hampden Estate|63|White overproof rum
Rum-Bar White Overproof|Worthy Park|63|White overproof rum
Pusser's Blue Label|Pusser's|42|Navy rum
Pusser's Gunpowder Proof|Pusser's|54.5|Navy rum
Bacardi Spiced|Bacardi|35|Spiced rum
Captain Morgan Original Spiced|Diageo|35|Spiced rum
Captain Morgan Private Stock|Diageo|40|Spiced rum
Chairman's Reserve Spiced|St. Lucia Distillers|40|Spiced rum
Don Q Oak Barrel Spiced|Destilería Serrallés|45|Spiced rum
The Kraken Black Spiced|Proximo|47|Spiced rum
Sailor Jerry|William Grant & Sons|46|Spiced rum` },
    { family: "Spirits", category: "Rum", subcategory: "Flavored", countsAs: "=", sizes: "750 1L 1.75L", bottles: `
Malibu Original|Pernod Ricard|21|Coconut rum
Malibu Pineapple|Pernod Ricard|21
Bacardi Coconut|Bacardi|35|Coconut rum
Bacardi Dragon Berry|Bacardi|35
Bacardi Limón|Bacardi|35
Bacardi Mango Chile|Bacardi|35
Blue Chair Bay Coconut|Blue Chair Bay||Coconut rum
Captain Morgan Coconut|Diageo|35|Coconut rum
Cruzan Coconut|Cruzan|21|Coconut rum
Cruzan Mango|Cruzan|21
Cruzan Pineapple|Cruzan|21
Kalani Coconut Liqueur|Kalani|30|Coconut liqueur
Parrot Bay Coconut|Diageo|21|Coconut rum
RumChata||13.75|RumChata
RumHaven Coconut|RumHaven|21|Coconut rum` },
    { family: "Spirits", category: "Rhum agricole and cachaça", countsAs: "Rhum agricole", sizes: "750 1L", bottles: `
Clément Blanc|Clément|40
Clément V.S.O.P.|Clément|40
Clément Canne Bleue|Clément|50
J.M Blanc|Rhum J.M|50
J.M V.S.O.P.|Rhum J.M|43
Neisson Blanc|Neisson|50
La Favorite Cœur de Canne|La Favorite|50
Saint James Royal Ambré|Saint James|
Avuá Prata|Avuá|42|Cachaça
Avuá Amburana|Avuá|40|Cachaça
Leblon|Leblon|40|Cachaça
Novo Fogo Silver|Novo Fogo|40|Cachaça
Novo Fogo Barrel-Aged|Novo Fogo|40|Cachaça
Pitú||40|Cachaça
Cachaça 51||40|Cachaça
Ypióca Prata|Ypióca||Cachaça
Batavia Arrack van Oosten|Haus Alpenz|50|Batavia arrack` },

    // ===== Tequila and agave =====
    { family: "Spirits", category: "Tequila", subcategory: "Blanco", countsAs: "Blanco tequila", sizes: "750 1L", bottles: `
1800 Silver|1800|40
21 Seeds Cucumber Jalapeño|21 Seeds|35|Jalapeño tequila
21 Seeds Grapefruit Hibiscus|21 Seeds|35|Flavored tequila
21 Seeds Valencia Orange|21 Seeds|35|Flavored tequila
818 Blanco|818 Tequila|40
Arette Blanco|Arette|40
ArteNOM 1579 Blanco|ArteNOM|40
Astral Blanco|Astral|46
Avión Silver|Avión|40
Camarena Silver|Familia Camarena|40
Casa Noble Crystal|Casa Noble|40
Casamigos Blanco|Casamigos|40
Cascahuín Blanco|Cascahuín|40
Cazadores Blanco|Cazadores|40
Centenario Plata|Gran Centenario|40
Cimarrón Blanco|Cimarrón|40
Clase Azul Plata|Clase Azul|40
Codigo 1530 Blanco|Código 1530|40
Corazón Blanco|Corazón|40
Corralejo Silver|Corralejo|40
Cuervo Especial Silver|Jose Cuervo|40
Cuervo Tradicional Plata|Jose Cuervo|40
Don Fulano Blanco|Don Fulano|40
Don Julio Blanco|Don Julio|40
El Jimador Silver|El Jimador|40
El Tesoro Blanco|El Tesoro|40
Espolòn Blanco|Espolòn|40
Exotico Blanco|Exotico|40
Fortaleza Blanco|Fortaleza|40
Fortaleza Still Strength Blanco|Fortaleza|46
G4 Blanco|G4|40
Herradura Silver|Herradura|40
Hornitos Plata|Sauza|40
Hussong's Platinum|Hussong's|40
LALO Blanco|LALO|40
Lunazul Blanco|Lunazul|40
Maestro Dobel Diamante|Maestro Dobel|40|Cristalino tequila
Mi Campo Blanco|Mi Campo|40
Milagro Silver|Milagro|40
Ocho Plata|Tequila Ocho|40
Olmeca Altos Plata|Olmeca Altos|40
Partida Blanco|Partida|40
Pasote Blanco|Pasote|40
Patrón Silver|Patrón|40
Pueblo Viejo Blanco|Pueblo Viejo|40
Sauza Silver|Sauza|40
Siembra Azul Blanco|Siembra Azul|40
Siete Leguas Blanco|Siete Leguas|40
Socorro Blanco|Socorro|40
Tanteo Jalapeño|Tanteo||Jalapeño tequila
Tapatio Blanco|Tapatío|40
Tapatio Blanco 110|Tapatío|55
Teremana Blanco|Teremana|40
Tres Agaves Blanco|Tres Agaves|40
Tres Generaciones Plata|Sauza|40
Tromba Blanco|Tromba|40
Volcan De Mi Tierra Blanco|Volcán|40
Wild Common Blanco|Wild Common|42` },
    { family: "Spirits", category: "Tequila", subcategory: "Reposado", countsAs: "Reposado tequila", sizes: "750 1L", bottles: `
1800 Reposado|1800|40
818 Reposado|818 Tequila|40
Arette Reposado|Arette|40
ArteNOM 1414 Reposado|ArteNOM|40
Avión Reposado|Avión|40
Camarena Reposado|Familia Camarena|40
Casamigos Reposado|Casamigos|40
Cazadores Reposado|Cazadores|40
Centenario Reposado|Gran Centenario|40
Cimarrón Reposado|Cimarrón|40
Clase Azul Reposado|Clase Azul|40
Corralejo Reposado|Corralejo|40
Cuervo Especial Gold|Jose Cuervo|40|Gold tequila
Cuervo Tradicional Reposado|Jose Cuervo|40
Don Julio Reposado|Don Julio|40
El Jimador Reposado|El Jimador|40
El Tesoro Reposado|El Tesoro|40
Espolòn Reposado|Espolòn|40
Exotico Reposado|Exotico|40
Fortaleza Reposado|Fortaleza|40
G4 Reposado|G4|40
Herradura Reposado|Herradura|40
Hornitos Reposado|Sauza|40
Lunazul Reposado|Lunazul|40
Milagro Reposado|Milagro|40
Mi Campo Reposado|Mi Campo|40
Ocho Reposado|Tequila Ocho|40
Olmeca Altos Reposado|Olmeca Altos|40
Partida Reposado|Partida|40
Patrón Reposado|Patrón|40
Pueblo Viejo Reposado|Pueblo Viejo|40
Sauza Gold|Sauza|40|Gold tequila
Siete Leguas Reposado|Siete Leguas|40
Tapatio Reposado|Tapatío|40
Teremana Reposado|Teremana|40
Tres Agaves Reposado|Tres Agaves|40` },
    { family: "Spirits", category: "Tequila", subcategory: "Añejo and cristalino", countsAs: "Añejo tequila", sizes: "750", bottles: `
1800 Añejo|1800|40
1800 Cristalino|1800||Cristalino tequila
Avión Reserva 44|Avión|40
Casamigos Añejo|Casamigos|40
Cazadores Añejo|Cazadores|40
Centenario Cristalino|Gran Centenario|40|Cristalino tequila
Cincoro Añejo|Cincoro|40
Clase Azul Añejo|Clase Azul|40
Cuervo Reserva de la Familia Extra Añejo|Jose Cuervo|40
Don Julio Añejo|Don Julio|40
Don Julio 70 Cristalino|Don Julio||Cristalino tequila
Don Julio 1942|Don Julio|40
El Tesoro Añejo|El Tesoro|40
Espolòn Añejo|Espolòn|40
Espolòn Cristalino|Espolòn|40|Cristalino tequila
Fortaleza Añejo|Fortaleza|40
Herradura Añejo|Herradura|40
Herradura Ultra|Herradura|40|Cristalino tequila
Herradura Selección Suprema|Herradura|40
Hornitos Black Barrel|Sauza|40
Hornitos Cristalino|Sauza|40|Cristalino tequila
Lunazul Añejo|Lunazul|40
Milagro Añejo|Milagro|40
Ocho Añejo|Tequila Ocho|40
Patrón Añejo|Patrón|40
Patrón El Alto|Patrón|40
Siete Leguas Añejo|Siete Leguas|40
Tapatio Añejo|Tapatío|40
Teremana Añejo|Teremana|40
Tres Generaciones Añejo|Sauza|40` },
    { family: "Spirits", category: "Mezcal and other agave", countsAs: "Mezcal", sizes: "750 1L", bottles: `
400 Conejos Joven|400 Conejos|
Alipús San Andrés|Alipús|
Alipús San Juan|Alipús|
Amarás Verde|Mezcal Amarás|42
Amarás Espadín|Mezcal Amarás|41
Banhez Ensemble|Banhez|42
Bozal Ensamble|Bozal|47
Bozal Cuishe|Bozal|47
Casamigos Mezcal|Casamigos|40
Creyente Joven|Creyente|40
Del Maguey Vida|Del Maguey|42
Del Maguey Chichicapa|Del Maguey
Del Maguey San Luis del Río|Del Maguey
Del Maguey Tobalá|Del Maguey
Derrumbes San Luis Potosí|Derrumbes
Dos Hombres Espadín|Dos Hombres|42
El Silencio Espadín|El Silencio|40
Fidencio Clásico|Fidencio
Ilegal Joven|Ilegal|40
Ilegal Reposado|Ilegal|40
La Luna Cupreata|La Luna
Los Amantes Joven|Los Amantes
Los Vecinos del Campo Espadín||45
Madre Espadín & Cuishe|Madre|45
Mezcal Union Uno|Mezcal Unión|40
Mezcal Vago Elote|Mezcal Vago
Mezcal Vago Espadín|Mezcal Vago
Montelobos Espadín|Montelobos|43.2
Rey Campero Espadín|Rey Campero
Siete Misterios Doba-Yej|Siete Misterios|44
Sombra|Sombra|45
Xicaru Silver|Xicaru
Hacienda de Chihuahua Sotol Plata|Hacienda de Chihuahua||Sotol
Desert Door Original|Desert Door|40|Sotol
La Higuera Cedrosanum|La Higuera||Sotol
La Venenosa Raicilla Sierra|La Venenosa||Raicilla
Cielo Rojo Bacanora|Cielo Rojo||Bacanora` },

    // ===== Brandy =====
    { family: "Spirits", category: "Brandy", subcategory: "Cognac and Armagnac", countsAs: "Cognac", sizes: "750 1L", bottles: `
Courvoisier VS|Courvoisier|40
Courvoisier VSOP|Courvoisier|40
Courvoisier XO|Courvoisier|40
D'Ussé VSOP|D'Ussé|40
D'Ussé XO|D'Ussé|40
Delamain Pale & Dry XO|Delamain|
Hennessy VS|Hennessy|40
Hennessy VSOP Privilège|Hennessy|40
Hennessy XO|Hennessy|40
Hine Rare VSOP|Hine|40
H by Hine VSOP|Hine|40
Martell VS|Martell|40
Martell VSOP|Martell|40
Martell Blue Swift|Martell|40
Martell Cordon Bleu|Martell|40
Camus VSOP|Camus|40
Pierre Ferrand Ambre|Maison Ferrand|40
Pierre Ferrand 1840|Maison Ferrand|45
Rémy Martin VSOP|Rémy Martin|40
Rémy Martin 1738|Rémy Martin|40
Rémy Martin XO|Rémy Martin|40
Park VS Carte Blanche|Cognac Park|40
Larressingle VSOP|Larressingle|40|Armagnac
Marie Duffau Napoléon|Marie Duffau|40|Armagnac
Tariquet VSOP|Château du Tariquet|40|Armagnac` },
    { family: "Spirits", category: "Brandy", subcategory: "Brandy, pisco and eau de vie", countsAs: "Brandy", sizes: "750 1L", bottles: `
Christian Brothers VS|Heaven Hill|40
Copper & Kings American Craft Brandy|Copper & Kings|45
E&J VS|E. & J. Gallo|40
E&J VSOP|E. & J. Gallo|40
Germain-Robin|Germain-Robin|40
Korbel Brandy|Korbel|40
Paul Masson Grande Amber VS|Paul Masson|40
Raynal VSOP|Raynal|40
St-Rémy VSOP|St-Rémy|40
Cardenal Mendoza Solera Gran Reserva|Sánchez Romate|40|Spanish brandy
Gran Duque de Alba|Gran Duque de Alba|40|Spanish brandy
Lustau Solera Reserva Brandy|Lustau|40|Spanish brandy
Laird's Applejack|Laird & Company||Applejack
Laird's Straight Apple Brandy Bottled-in-Bond|Laird & Company|50|Apple brandy
Boulard VSOP Calvados|Boulard|40|Calvados
Busnel VSOP Calvados|Busnel|40|Calvados
Daron Fine Calvados|Daron|40|Calvados
Barsol Primero Quebranta|Barsol||Pisco
Capurro Pisco|Capurro||Pisco
Campo de Encanto Pisco|Campo de Encanto||Pisco
Macchu Pisco|Macchu Pisco|40|Pisco
Capel Pisco|Capel||Pisco
Clear Creek Pear Brandy|Clear Creek|40|Pear brandy
Clear Creek Kirschwasser|Clear Creek|40|Kirschwasser
St. George Pear Brandy|St. George Spirits|40|Pear brandy
Nardini Grappa Bianca|Nardini|50|Grappa
Nonino Grappa Chardonnay|Nonino|41|Grappa
Singani 63|Casa Real|40|Singani` },

    // ===== Other spirits =====
    { family: "Spirits", category: "Absinthe, aquavit and more", countsAs: "Absinthe", sizes: "750", bottles: `
Absente|Distilleries et Domaines de Provence|
Kübler Absinthe Superieure|Kübler|53
La Clandestine|Artemisia|53
Lucid Absinthe|Hood River Distillers|62
Pernod Absinthe|Pernod Ricard|68
St. George Absinthe Verte|St. George Spirits|60
Vieux Pontarlier|Emile Pernot|65
Herbsaint Original|Sazerac|50|Herbsaint
Pernod|Pernod Ricard|40|Pastis
Ricard|Pernod Ricard|45|Pastis
Aalborg Taffel Akvavit|Aalborg|45|Aquavit
Krogstad Festlig Aquavit|House Spirits|40|Aquavit
Linie Aquavit|Linie|41.5|Aquavit
Brennivín||40|Aquavit
Ouzo 12||40|Ouzo
Metaxa Ouzo|Metaxa||Ouzo
Arak Razzouk|Lebanese Arak Corp.||Arak
Iichiko Saiten|Iichiko|43|Shochu
Iichiko Silhouette|Iichiko|25|Shochu
Jinro Chamisul Fresh|HiteJinro||Soju|375
Jinro Chamisul Original|HiteJinro|20.1|Soju|375
Everclear 190|Luxco|95|Grain alcohol
Everclear 151|Luxco|75.5|Grain alcohol
Ming River Baijiu|Ming River|45|Baijiu` }
];
