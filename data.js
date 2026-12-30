// Sample studio copy and specifications for review.
export const routes={'/home':'Home','/services':'Services','/gallery':'Gallery','/about':'About','/contact':'Contact','/privacy':'Privacy Policy'}
export const studio={
  name:'Glass World', label:'Architectural glass studio',
  intro:'Bespoke glass for architecture and interiors, shaped by light and crafted with precision.',
  offers:[
    ['15% off glass partitions','On custom interior installations.'],
    ['Complimentary design consultation','For new residential projects.'],
    ['10% off bespoke mirrors','On pairs made to the same dimensions.']
  ],
  home:'Rooms shaped by light.',
  pillars:[
    ['Clarity','We study where daylight falls and which views matter before choosing a pane.'],
    ['Restraint','Slim frames and quiet fittings leave the architecture in view.'],
    ['Craft','We refine every edge, joint and handle, from the first drawing to the final fit.']
  ],
  about:'A studio for glass and light.',
  story:[
    'Glass World began with a small workshop and a simple question. How do you divide a room without losing its light?',
    'Today we work with homeowners, architects and interior designers on everything from a single arched mirror to a glazed courtyard. We start on site, tracing views and measuring the openings by hand.',
    'Back in the studio, we compare samples in changing light. The same team follows the work through cutting, finishing and installation.'
  ],
  metrics:[['12','Years in practice'],['240+','Projects completed'],['16','Studio members']],
  contact:{email:'studio@glassworld.example',phone:'+91 00000 00000',address:'',hours:'Monday – Saturday, 10 am – 6 pm IST'},
  effectiveDate:'2026-12-26',
  privacy:[
    ['Site use','The site displays studio information and project examples. It uses no analytics, tracking cookies or advertising scripts.'],
    ['Inquiry details','Glass World stores contact form entries and assistant contact details in Supabase for studio follow-up. These include your phone and email, the assistant entry page or the name and project details on your inquiry. Chat history and the assistant welcome are kept for this tab.'],
    ['Project links','An inquiry link includes a product identifier in the page address to fill in the project field. The address may appear in your browser history or in server access logs.'],
    ['Direct contact','Email and telephone links open your own applications. If you contact the studio directly, the studio uses the information you provide to respond to your request.'],
    ['Questions','For questions about privacy or to request changes to information shared directly, contact the studio at the email below.']
  ]
}
export const categories=['All','Architectural','Interior','Custom']
export const finishes=['Clear','Frosted','Smoked']
export const services=[
  {id:'rail',name:'Glass balustrades',category:'Architectural',type:'Laminated toughened',thickness:'17.52 mm',application:'Staircases and landings',finishes:['Clear','Smoked']},
  {id:'screen',name:'Interior partitions',category:'Interior',type:'Fluted toughened',thickness:'10 mm',application:'Living spaces and offices',finishes},
  {id:'arch',name:'Bespoke mirrors',category:'Custom',type:'Silvered float',thickness:'6 mm',application:'Vanities and dressing rooms',finishes:['Silver','Bronze','Grey']},
  {id:'wall',name:'Glass façades',category:'Architectural',type:'Insulated low-E',thickness:'24 mm',application:'Exterior glazing',finishes:['Clear','Smoked']},
  {id:'shower',name:'Shower enclosures',category:'Interior',type:'Toughened safety',thickness:'10 mm',application:'Walk-in showers',finishes},
  {id:'table',name:'Glass furniture',category:'Custom',type:'Low-iron toughened',thickness:'15 mm',application:'Coffee and side tables',finishes}
]
export const gallery=[
  {id:'rail',title:'Floating stair',image:'/assets/rail.jpg'},
  {id:'screen',title:'Reeded divide',image:'/assets/screen.jpg'},
  {id:'arch',title:'Arch mirror',image:'/assets/arch.jpg'},
  {id:'wall',title:'Garden pavilion',image:'/assets/wall.jpg'},
  {id:'shower',title:'Stone bath',image:'/assets/shower.jpg'},
  {id:'table',title:'Fold table',image:'/assets/table.jpg'}
]
