export {reviewExperience} from '../services/experienceIntelligence.js'

const india=/\b(india|bengaluru|bangalore|hyderabad|pune|chennai|mumbai|delhi|noida|gurugram|gurgaon|kolkata|ahmedabad|kochi|cochin|trivandrum|thiruvananthapuram|coimbatore|indore|jaipur|chandigarh|mohali|bhubaneswar|mysore|mysuru|kozhikode)\b/i
const foreign=/\b(u\.?s\.?|usa|united states|canada|uk|united kingdom|europe|emea|australia|germany|france|netherlands|spain|poland|ireland|brazil|mexico|singapore|japan|philippines|israel|china|new york|san francisco|london|toronto|berlin|sydney)\b/i
export function reviewLocation(location='',description='') {
  const remote=/\bremote\b/i.test(location)
  const denied=/\b(?:not|no|excluding|except)\s+(?:(?:available|eligible|open) (?:in|from|to)\s+)?india\b|\bindia\s+(?:is\s+)?not (?:eligible|supported|included)\b|\b(?:not hiring|cannot hire|unable to hire)\s+(?:in|from)\s+india\b/i.test(location+'\n'+description)
  const restricted=foreign.test(location)&&!india.test(location)
  const explicitRemoteIndia=/\bremote[^.\n]{0,40}\b(?:in|from|within|open to|available to|eligible in)\s+india\b|\bremote\s*[-|,]\s*india\b|\bindia\s*[-|,]\s*remote\b|\bremote[^.\n]{0,45}\bindia applicants\b/i.test(location+'\n'+description)
  const countryOnly=/\b(?:must|need to|should)\s+(?:be\s+)?(?:based|located|reside|resident|authorized to work)\s+(?:in\s+)?(?:the\s+)?(?:united states|usa|u\.s\.|canada|uk|united kingdom|europe|germany|australia)\b|\b(?:only|exclusively)\s+(?:in|within|from|for)\s+(?:the\s+)?(?:us|usa|united states|canada|uk|europe)\b/i.test(description)
  const countryLists=[...description.matchAll(/\b(?:eligible|supported|hiring|available) countries\s*[:–-]\s*([^.!?\n]+)/gi)].map(m=>m[1])
  const listIndia=countryLists.some(list=>india.test(list)),listRestricted=countryLists.length>0&&!listIndia
  const geography=denied||restricted||(remote&&(countryOnly||listRestricted)&&!india.test(location))?'other':india.test(location)&&(countryOnly||listRestricted)?'unknown':india.test(location)?remote?'india_remote':'india':remote&&(explicitRemoteIndia||listIndia)?'india_remote':remote||!location||/\b(apac|asia)\b/i.test(location)||/^(hybrid|on[ -]?site|multiple locations?|flexible|global|worldwide|anywhere|not specified|unspecified)$/i.test(location.trim())?'unknown':'other'
  return {geography,remote}
}
