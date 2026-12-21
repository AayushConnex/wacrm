import type { TemplateCarouselCard } from '@/types'

/** Content supplied with the ConnexSoul carousel artwork. */
export const connexSoulCarousel = {
  name: 'connexsoul_ambassador_carousel_form_v2',
  language: 'en',
  body: "Hi {{1}} 👋 We're building ConnexSoul: one home for every community around you, from your college and area to your cause and society. It's coming soon. We're looking for people who already bring others together. Swipe to find your role 👉",
  sample: 'Priya',
}

const cards = [
  ['card1_welcome.png', "One place for your college, your area, your cause and your society. ConnexSoul is coming soon, and we're building it with you."],
  ['card2_college.png', "Bring your stream, batch, clubs and fests into one space your whole campus can find. Become your college's ambassador."],
  ['card3_area.png', "Be the person your neighbourhood turns to for events, local businesses and help nearby. Lead your area's community."],
  ['card4_ngo.png', 'Gather volunteers near you, announce drives in one place and share the good work your cause does.'],
  ['card5_society.png', 'No more notices lost under forwards. Give your residents one clear space for updates, events and neighbours.'],
  ['card6_community.png', 'Your college, area, cause, society, passion or club: start the community your people need. Free to apply.'],
] as const

export function buildConnexSoulCards(mediaUrls: string[], leadFormId?: string): TemplateCarouselCard[] {
  if (mediaUrls.length !== cards.length) throw new Error('Six carousel images are required')
  return cards.map(([, body_text], i) => ({
    media_type: 'image',
    media_url: mediaUrls[i],
    body_text,
    buttons: [{
      type: 'URL',
      text: i === 0 ? 'know more' : 'apply as ambassador',
      url: i === 0 ? 'https://connexsoul.com' : 'https://join.connexsoul.com/r/VE4qMXdgpPA1',
    }, ...(leadFormId !== undefined ? [{ type: 'QUICK_REPLY' as const, text: 'Fill form', lead_form_id: leadFormId }] : [])],
  }))
}

export const connexSoulImages = cards.map(([file]) => file)
