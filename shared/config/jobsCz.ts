// Jobs.cz homepage, Obory directory.
export interface JobsCzCategory {
  id: string;
  name: string;
  url: string;
}

export const jobsCzCategories: readonly JobsCzCategory[] = [
  { id: "200900001", name: "Administrativa", url: "https://www.jobs.cz/prace/?field%5B%5D=200900001" },
  { id: "200900047", name: "Auto - moto", url: "https://www.jobs.cz/prace/?field%5B%5D=200900047" },
  { id: "200900002", name: "Bankovnictví a finanční služby", url: "https://www.jobs.cz/prace/?field%5B%5D=200900002" },
  { id: "200900003", name: "Cestovní ruch a ubytování", url: "https://www.jobs.cz/prace/?field%5B%5D=200900003" },
  { id: "200900004", name: "Chemický průmysl", url: "https://www.jobs.cz/prace/?field%5B%5D=200900004" },
  { id: "200900005", name: "Doprava, logistika a zásobování", url: "https://www.jobs.cz/prace/?field%5B%5D=200900005" },
  { id: "200900007", name: "Ekonomika a podnikové finance", url: "https://www.jobs.cz/prace/?field%5B%5D=200900007" },
  { id: "200900008", name: "Elektrotechnika a energetika", url: "https://www.jobs.cz/prace/?field%5B%5D=200900008" },
  { id: "200900046", name: "Farmacie", url: "https://www.jobs.cz/prace/?field%5B%5D=200900046" },
  { id: "200900009", name: "Gastronomie a pohostinství", url: "https://www.jobs.cz/prace/?field%5B%5D=200900009" },
  { id: "200900011", name: "IS/IT: Konzultace, analýzy a projektové řízení", url: "https://www.jobs.cz/prace/?field%5B%5D=200900011" },
  { id: "200900012", name: "IS/IT: Správa systémů a HW", url: "https://www.jobs.cz/prace/?field%5B%5D=200900012" },
  { id: "200900013", name: "IS/IT: Vývoj aplikací a systémů", url: "https://www.jobs.cz/prace/?field%5B%5D=200900013" },
  { id: "200900014", name: "Kultura, umění a tvůrčí práce", url: "https://www.jobs.cz/prace/?field%5B%5D=200900014" },
  { id: "200900015", name: "Kvalita a kontrola jakosti", url: "https://www.jobs.cz/prace/?field%5B%5D=200900015" },
  { id: "200900017", name: "Marketing", url: "https://www.jobs.cz/prace/?field%5B%5D=200900017" },
  { id: "200900018", name: "Média, reklama a PR", url: "https://www.jobs.cz/prace/?field%5B%5D=200900018" },
  { id: "200900019", name: "Nákup", url: "https://www.jobs.cz/prace/?field%5B%5D=200900019" },
  { id: "200900020", name: "Ostraha a bezpečnost", url: "https://www.jobs.cz/prace/?field%5B%5D=200900020" },
  { id: "200900021", name: "Personalistika a HR", url: "https://www.jobs.cz/prace/?field%5B%5D=200900021" },
  { id: "200900022", name: "Pojišťovnictví", url: "https://www.jobs.cz/prace/?field%5B%5D=200900022" },
  { id: "200900023", name: "Potravinářství", url: "https://www.jobs.cz/prace/?field%5B%5D=200900023" },
  { id: "200900026", name: "Prodej a obchod", url: "https://www.jobs.cz/prace/?field%5B%5D=200900026" },
  { id: "200900025", name: "Právní služby", url: "https://www.jobs.cz/prace/?field%5B%5D=200900025" },
  { id: "200900029", name: "Služby", url: "https://www.jobs.cz/prace/?field%5B%5D=200900029" },
  { id: "200900031", name: "Stavebnictví a reality", url: "https://www.jobs.cz/prace/?field%5B%5D=200900031" },
  { id: "200900032", name: "Strojírenství", url: "https://www.jobs.cz/prace/?field%5B%5D=200900032" },
  { id: "200900030", name: "Státní a veřejná správa", url: "https://www.jobs.cz/prace/?field%5B%5D=200900030" },
  { id: "200900033", name: "Technika a vývoj", url: "https://www.jobs.cz/prace/?field%5B%5D=200900033" },
  { id: "200900034", name: "Telekomunikace", url: "https://www.jobs.cz/prace/?field%5B%5D=200900034" },
  { id: "200900039", name: "Vrcholový management", url: "https://www.jobs.cz/prace/?field%5B%5D=200900039" },
  { id: "200900040", name: "Vydavatelství, tisk a polygrafie", url: "https://www.jobs.cz/prace/?field%5B%5D=200900040" },
  { id: "200900041", name: "Vzdělávání a školství", url: "https://www.jobs.cz/prace/?field%5B%5D=200900041" },
  { id: "200900045", name: "Výroba a průmysl", url: "https://www.jobs.cz/prace/?field%5B%5D=200900045" },
  { id: "200900038", name: "Věda a výzkum", url: "https://www.jobs.cz/prace/?field%5B%5D=200900038" },
  { id: "200900043", name: "Zdravotnictví a sociální péče", url: "https://www.jobs.cz/prace/?field%5B%5D=200900043" },
  { id: "200900044", name: "Zemědělství, lesnictví a ekologie", url: "https://www.jobs.cz/prace/?field%5B%5D=200900044" },
  { id: "200900042", name: "Zákaznický servis", url: "https://www.jobs.cz/prace/?field%5B%5D=200900042" },
  { id: "200900027", name: "Řemeslné a manuální práce", url: "https://www.jobs.cz/prace/?field%5B%5D=200900027" },
];

export const jobsCzLocations = [
  { id: "praha", name: "Praha" },
  { id: "brno", name: "Brno" },
  { id: "plzen", name: "Plzeň" },
  { id: "ostrava", name: "Ostrava" },
  { id: "olomouc", name: "Olomouc" },
  { id: "hradec-kralove", name: "Hradec Králové" },
  { id: "ceske-budejovice", name: "České Budějovice" },
  { id: "all", name: "All Czechia" },
] as const;

export type JobsCzLocationId = (typeof jobsCzLocations)[number]["id"];
export const defaultJobsCzCategoryLocation: JobsCzLocationId = "praha";
export const maxJobsCzPages = 100;
