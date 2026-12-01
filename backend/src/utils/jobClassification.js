// Shared deterministic discovery/retrieval review. No inference or data mutation.
export function reviewExperience(title='',description='',fallback='unknown') {
  const required=[],preferred=[],ranges=[]
  let preferredSection=false,explicitZero=false,unparsedYears=false
  const numbers={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20}
  const text=description.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b(?=\s*(?:[-–—]|to|years?|yrs?))/gi,word=>String(numbers[word.toLowerCase()]))
  for(const line of text.split(/\n|(?<=[.!?;])\s+/)) {
    if(/^\s*(?:preferred|nice to have|bonus|good to have|desirable)/i.test(line))preferredSection=true
    if(/^\s*(?:required|minimum|must have|qualifications|requirements|your skills and experience|what we(?:'|’)?re looking for|who you are|what you (?:bring|need)|responsibilities|what you(?:'|’)?ll do)/i.test(line))preferredSection=false
    if(/\b(?:no (?:(?:prior|previous|professional|work|commercial)\s+){0,3}experience (?:is )?(?:required|necessary|needed)|fresh graduates? (?:are )?(?:welcome|encouraged)|freshers? (?:are )?(?:welcome|encouraged))\b/i.test(line)&&!preferredSection)explicitZero=true
    let parsed=false
    for(const match of line.matchAll(/\b(\d{1,2})(?:\s*(?:[-–—]|to|and)\s*(\d{1,2}))?\s*\+?\s*(?:years?|yrs?)\b/gi)) {
      const before=line.slice(0,match.index),after=line.slice(match.index+match[0].length)
      // Company age, degree duration, team composition and mentoring are not applicant requirements.
      if(/\b(?:founded|company has|we have|our team has|mentor(?:ing)?|mentee|team of)\b[^.;\n]{0,100}$/i.test(before)||/^\s*(?:of\s+)?(?:old|ago|degree|bachelor|master|college|university|education|study)/i.test(after))continue
      const contextual=/\bexperience\s*[:–—-]?\s*(?:between\s+)?$/i.test(before)||/^\s*[^.!?;\n]{0,90}\bexperience\b/i.test(after)||/^\s+(?:of\s+|in\s+)?(?:building|developing|supporting|working|programming|software (?:development|engineering)|backend|frontend|testing)\b/i.test(after)
      if(!contextual){unparsedYears=true;continue}
      parsed=true
      const preferredAt=Math.max(...['preferred','nice to have','bonus','ideally','desirable'].map(w=>before.toLowerCase().lastIndexOf(w)))
      const requiredAt=Math.max(...['required','minimum','must'].map(w=>before.toLowerCase().lastIndexOf(w)))
      const afterExperience=after.replace(/^\s*[^.!?;\n]{0,90}?\bexperience\b/i,'')
      const suffixPreferred=/^\s*(?:(?:is|are|strongly)\s+)*(?:preferred|nice to have|a bonus|ideally)\b/i.test(afterExperience)
      const suffixRequired=/^\s*(?:(?:is|are)\s+)*(?:required|mandatory|a must)\b/i.test(afterExperience)
      const optional=suffixRequired?false:suffixPreferred?true:preferredAt>=0||requiredAt>=0?preferredAt>requiredAt:preferredSection
      const min=Number(match[1]),max=match[2]===undefined?null:Number(match[2])
      if(max!==null&&max<min){unparsedYears=true;continue}
      ;(optional?preferred:required).push(min)
      if(!optional)ranges.push({minimum:min,maximum:max})
    }
    if(!parsed&&/\b\d{1,2}\+?\s+(?:years?|yrs?)\b/i.test(line)&&/\b(?:required|minimum|must|experience)\b/i.test(line))unparsedYears=true
  }
  const minimumYears=required.length?Math.max(...required):explicitZero?0:null
  const senior=/\b(senior|sr\.?|staff|principal|architect|manager|director|lead|head)\b/i.test(title)
  const intern=/\bintern(?:ship)?\b/i.test(title)
  const graduate=/\b(fresh(?:er| graduate)s?|entry[ -]level|new grad(?:uate)?|graduate(?: engineer| developer| trainee| program)?|no experience)\b/i.test(title)
  const junior=/\b(?:junior|jr\.?|associate (?:software|backend|frontend|full[ -]?stack|qa|test|devops)|(?:software|development|backend|frontend) engineer\s*[-–]?\s*(?:i|1)|sde\s*[-–]?\s*(?:i|1))\b(?!\s*(?:i|v|\d))/i.test(title)
  const higherGrade=/\b(?:software engineer|systems engineer|sde)\s*[-–]?\s*(?:iii|iv|3|4)\b/i.test(title)
  const byYears=minimumYears===null?'unknown':minimumYears>=5?'senior':minimumYears>=3?'experienced':minimumYears>=1?'junior':'entry_level'
  // Senior titles and high explicit requirements always win over junior wording elsewhere.
  let experience=senior?'senior':byYears==='senior'?'senior':intern?'internship':graduate?'entry_level':minimumYears!==null?byYears:junior?'junior':fallback
  const conflicting=!senior&&((graduate&&minimumYears>0)||(junior&&minimumYears>2)||(intern&&minimumYears>0)||(higherGrade&&(minimumYears===null||minimumYears<3))||((graduate||junior||intern)&&unparsedYears&&minimumYears===null))
  if(conflicting)experience='unknown'
  return {experience,minimumYears,maximumYears:ranges.length&&ranges.every(r=>r.maximum!==null)?Math.max(...ranges.map(r=>r.maximum)):null,preferredYears:preferred.length?Math.max(...preferred):null,
    projectOrInternshipAccepted:/\b(?:equivalent|relevant|academic)\b[^.!?\n]{0,60}\b(?:projects?|internships?)\b|\b(?:projects?|internships?)\b[^.!?\n]{0,45}\b(?:accepted|welcome|count|equivalent)\b/i.test(description),
    ambiguousYears:unparsedYears&&minimumYears===null,conflicting,requiredExperienceKnown:minimumYears!==null||senior||intern||graduate||junior}
}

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
