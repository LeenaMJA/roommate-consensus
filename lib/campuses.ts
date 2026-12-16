import type { Point } from './types'

// Public search suggestions only. No entry is a default. Each pair of links gives
// the campus or landmark address and a reference for its approximate map point.
// Points represent the site, not a specific door or a walking destination.
export const campuses: { name: string; address: string; aliases: string[]; point: Point }[] = [
  // https://www.utoronto.ca/contacts
  // https://en.wikipedia.org/wiki/Simcoe_Hall
  {
    name: 'University of Toronto – St. George Campus',
    address: "27 King's College Circle, Toronto, ON",
    aliases: [
      'U of T',
      'UofT',
      'U of T St George',
      'UofT St George',
      'UTSG',
      'St George Campus',
      'University of Toronto St George',
      'Simcoe Hall',
      '27 Kings College Circle',
    ],
    point: { lat: 43.6609, lng: -79.396 },
  },
  // https://www.torontomu.ca/contact/
  // https://en.wikipedia.org/wiki/Toronto_Metropolitan_University
  {
    name: 'Toronto Metropolitan University',
    address: '350 Victoria Street, Toronto, ON',
    aliases: ['TMU', 'Ryerson', 'Ryerson University', 'Toronto Metropolitan'],
    point: { lat: 43.6577, lng: -79.3802 },
  },
  // https://www.yorku.ca/about/contact/
  // https://en.wikipedia.org/wiki/York_University
  {
    name: 'York University – Keele Campus',
    address: '4700 Keele Street, Toronto, ON',
    aliases: ['York U', 'YorkU', 'York University Keele', 'Keele Campus', 'York University North York'],
    point: { lat: 43.7731, lng: -79.5036 },
  },
  // https://www.ocadu.ca/about-ocad-u
  // https://en.wikipedia.org/wiki/OCAD_University
  {
    name: 'OCAD University',
    address: '100 McCaul Street, Toronto, ON',
    aliases: ['OCAD', 'OCAD U', 'OCADU', 'Ontario College of Art and Design'],
    point: { lat: 43.6531, lng: -79.3912 },
  },
  // https://www.utoronto.ca/contacts
  // https://en.wikipedia.org/wiki/University_of_Toronto_Scarborough
  {
    name: 'University of Toronto Scarborough',
    address: '1265 Military Trail, Scarborough, ON',
    aliases: ['UTSC', 'U of T Scarborough', 'UofT Scarborough', 'Scarborough Campus'],
    point: { lat: 43.7844, lng: -79.1874 },
  },
  // https://www.utoronto.ca/contacts
  // https://en.wikipedia.org/wiki/University_of_Toronto_Mississauga
  {
    name: 'University of Toronto Mississauga',
    address: '3359 Mississauga Road, Mississauga, ON',
    aliases: ['UTM', 'U of T Mississauga', 'UofT Mississauga', 'Mississauga Campus', 'Erindale College'],
    point: { lat: 43.5483, lng: -79.6633 },
  },
  // https://mi.mcmaster.ca/getting-to-mcmaster/
  // https://en.wikipedia.org/wiki/McMaster_University
  {
    name: 'McMaster University',
    address: '1280 Main Street West, Hamilton, ON',
    aliases: ['McMaster', 'Mac', 'McMaster Hamilton', '1280 Main St W'],
    point: { lat: 43.2633, lng: -79.9189 },
  },
  // https://www.mcgill.ca/studentlifeandlearning/contact-us
  // https://en.wikipedia.org/wiki/McGill_University
  {
    name: 'McGill University – Downtown Campus',
    address: '845 Sherbrooke Street West, Montréal, QC',
    aliases: ['McGill', 'McGill Montreal', 'Université McGill', '845 rue Sherbrooke Ouest'],
    point: { lat: 45.505, lng: -73.5775 },
  },
  // https://events.ubc.ca/venue/university-services-building-usb/
  // https://en.wikipedia.org/wiki/University_of_British_Columbia
  {
    name: 'University of British Columbia – Vancouver Campus',
    address: '2329 West Mall, Vancouver, BC',
    aliases: ['UBC', 'UBC Vancouver', 'University of British Columbia Vancouver', 'Point Grey Campus'],
    point: { lat: 49.2647, lng: -123.2528 },
  },
  // https://www.uwo.ca/
  // https://en.wikipedia.org/wiki/University_of_Western_Ontario
  {
    name: 'Western University',
    address: '1151 Richmond Street, London, ON',
    aliases: ['Western', 'UWO', 'University of Western Ontario'],
    point: { lat: 43.0083, lng: -81.2725 },
  },
  // https://www.uottawa.ca/en/contact
  // https://en.wikipedia.org/wiki/University_of_Ottawa
  {
    name: 'University of Ottawa',
    address: '75 Laurier Avenue East, Ottawa, ON',
    aliases: ['uOttawa', 'U Ottawa', 'Université d’Ottawa', '75 avenue Laurier Est'],
    point: { lat: 45.4222, lng: -75.6824 },
  },
  // https://www.queensu.ca/contacts
  // https://en.wikipedia.org/wiki/Queen%27s_University_at_Kingston
  {
    name: "Queen's University",
    address: '99 University Avenue, Kingston, ON',
    aliases: ['Queens', 'Queens University', "Queen's University at Kingston"],
    point: { lat: 44.225, lng: -76.495 },
  },
  // https://www.ucalgary.ca/
  // https://en.wikipedia.org/wiki/University_of_Calgary
  {
    name: 'University of Calgary',
    address: '2500 University Drive NW, Calgary, AB',
    aliases: ['UCalgary', 'U of C', 'UofC'],
    point: { lat: 51.0775, lng: -114.1331 },
  },
  // https://uwaterloo.ca/recreation-and-leisure-studies/about/map-directions
  // https://en.wikipedia.org/wiki/University_of_Waterloo
  {
    name: 'University of Waterloo',
    address: '200 University Avenue West, Waterloo, ON',
    aliases: ['UWaterloo', 'UW', '200 University Ave W'],
    point: { lat: 43.4769, lng: -80.5547 },
  },
  // https://www.toronto.ca/services-payments/venues-facilities-bookings/booking-city-facilities/civic-centres/
  // https://en.wikipedia.org/wiki/Toronto_City_Hall
  {
    name: 'Toronto City Hall',
    address: '100 Queen Street West, Toronto, ON',
    aliases: ['City Hall Toronto', '100 Queen St W', '100 Queen Street W'],
    point: { lat: 43.6533, lng: -79.3839 },
  },
  // https://torontounion.ca/visit/
  // https://en.wikipedia.org/wiki/Union_Station_(Toronto)
  {
    name: 'Union Station',
    address: '65 Front Street West, Toronto, ON',
    aliases: ['Toronto Union Station', 'Union Station Toronto', '65 Front St W', '65 Front Street W'],
    point: { lat: 43.6444, lng: -79.3803 },
  },
]
