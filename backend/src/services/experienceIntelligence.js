import {classifyCareerLevel} from './roleIntelligence.js'
const numbers={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,fifteen:15,twenty:20}
export function reviewExperience(title='',description='',fallback='unknown') {
 const required=[],preferred=[],evidence=[];let section='unknown',explicitZero=false,unparsedYears=false,experienceHeading=false
 for(const original of description.split(/\n|(?<=[!?;])\s+|(?<=\.)\s+(?=[A-Z])/)){
  const line=original.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\b(?=\s*(?:or more\s*)?(?:[-–—]|to|years?|yrs?))/gi,w=>String(numbers[w.toLowerCase()]))
  const heading=line.replace(/^\s*[-•*]\s*/,'').replace(/^\s*\d+[.)]\s*/,'').trim()
  const followsExperienceHeading=experienceHeading;experienceHeading=/^experience\s*:?$/i.test(heading)
  if(/^(?:preferred|nice to have|bonus|good to have|desirable|even better)/i.test(heading))section='preferred'
  if(/^(?:required|minimum|must have|qualifications|requirements|eligibility|your skills|what (?:we|you)|who you|key skills|skills [&and ]+experience|responsibilities)/i.test(heading))section='required'
  if(/\b(?:no (?:(?:prior|previous|professional|work|commercial)\s+){0,3}experience (?:is )?(?:required|necessary|needed)|fresh graduates? (?:are )?(?:welcome|encouraged)|freshers? (?:are )?(?:welcome|encouraged))\b/i.test(line)&&section!=='preferred')explicitZero=true
  let parsed=false
  for(const m of line.matchAll(/\b(\d{1,2})(?:\s*(?:[-–—]|to|and)\s*(\d{1,2}))?\s*(?:\+|or more|or above)?\s*(?:years?|yrs?)\b/gi)){
   const before=line.slice(0,m.index),after=line.slice(m.index+m[0].length)
   if(/\b(?:founded|company has|we have|our team has|mentor(?:ing)?|mentee|team of)\b[^.;\n]{0,100}$/i.test(before)||/^\s*(?:of\s+)?(?:old|ago|degree|bachelor|master|college|university|education|study)/i.test(after))continue
   const contextual=followsExperienceHeading||/\bexperience\b[^.!?;\n]{0,90}$/i.test(before)||/^\s*[^.!?;\n]{0,100}\bexperience\b/i.test(after)||/^\s+(?:of\s+|in\s+)?(?:building|developing|supporting|working|writing|programming|software|security engineering|backend|frontend|testing)\b/i.test(after)||/^\s+in\s+[^.!?;\n]{0,65}\b(?:engineering|development|research|mlops|qa|sdet)\b/i.test(after)
   if(!contextual){if(/experience|minimum|required/i.test(line))unparsedYears=true;continue}
   parsed=true
   const minimum=Number(m[1]),maximum=m[2]===undefined?null:Number(m[2]);if(maximum!==null&&maximum<minimum){unparsedYears=true;continue}
   // Only modifiers governing the tenure phrase can make tenure optional.
   const prefixPreferred=/\b(?:prefer(?:red|ably)?|nice to have|bonus|ideally|desirable)\b[^,;.!?]*$/i.test(before),prefixRequired=/\b(?:minimum|required|must|at least)\b[^,;.!?]*$/i.test(before)
   const suffix=after.replace(/^\s*[^,.!;?]{0,100}?\bexperience\b/i,'')
   const suffixPreferred=/^\s*(?:(?:is|are|strongly)\s+)*(?:preferred|nice to have|a bonus|ideally|is typical)\b/i.test(suffix),suffixRequired=/^\s*(?:(?:is|are)\s+)*(?:required|mandatory|a must)\b/i.test(suffix)
   const optional=suffixRequired||prefixRequired?false:suffixPreferred||prefixPreferred?true:section==='preferred'
   const kind=/\b(?:writing|programming in|coding in)\b/i.test(after)&&! /\b(?:professional|commercial|work)\b/i.test(line)?'skill_practice':'work_experience'
   const item={minimum,maximum,kind,text:original.trim(),classification:optional?'preferred':'required'}
   ;(optional?preferred:required).push(item);evidence.push(item)
  }
  if(!parsed&&/\b\d{1,2}\+?\s+(?:years?|yrs?)\b/i.test(line)&&/\b(?:required|minimum|must|experience)\b/i.test(line))unparsedYears=true
 }
 const career=classifyCareerLevel({title}),minimumYears=required.length?Math.max(...required.map(r=>r.minimum)):explicitZero?0:null
 const byYears=minimumYears===null?'unknown':minimumYears>=5?'senior':minimumYears>=3?'experienced':minimumYears>=1?'junior':'entry_level'
 const conflicting=career.level!=='senior'&&((career.level==='entry_level'&&minimumYears>0)||(career.level==='junior'&&minimumYears>2)||(career.level==='internship'&&minimumYears>0)||(['entry_level','junior','internship'].includes(career.level)&&unparsedYears&&minimumYears===null))
 const experience=career.level==='senior'?'senior':byYears==='senior'?'senior':conflicting?'unknown':career.level==='internship'?'internship':minimumYears!==null?byYears:career.level!=='unknown'?career.level:fallback
 const entryRouteConfirmed=!conflicting&&(minimumYears===null||minimumYears===0)&&(/\b(?:freshers?|new grad(?:uate)?|entry[ -]level)\b/i.test(title)||/\b(?:fresh graduates?[^.!?\n]{0,35}(?:may apply|welcome|encouraged)|hiring a fresher|seeking a fresher|freshers?\s*(?:\/|or)\s*(?:work\s+)?experienced)\b/i.test(description))
 const alternativeEntryRoute=/\b(?:recent graduate|currently studying|coursework|academic projects?|personal projects?|open[ -]source projects?)\b[^.!?\n]{0,180}\bor\b[^.!?\n]{0,100}\byears?\b|\byears?\b[^.!?\n]{0,160}\bor\b[^.!?\n]{0,90}\b(?:recent (?:cs )?(?:graduate|degree)|equivalent (?:hands[ -]on )?work|academic projects?)\b|\btargeting\b[^;\n]{0,100}\byears?\b[^\n]{0,100}\b(?:this is flexible|flexible for equivalent)\b/i.test(description)
 return {experience,careerLevel:career.level,minimumYears,entryRouteConfirmed,maximumYears:required.length&&required.every(r=>r.maximum!==null)?Math.max(...required.map(r=>r.maximum)):null,preferredYears:preferred.length?Math.max(...preferred.map(r=>r.minimum)):null,experienceEvidence:evidence,alternativeEntryRoute,
  projectOrInternshipAccepted:/\b(?:equivalent|relevant|academic)\b[^.!?\n]{0,60}\b(?:projects?|internships?)\b|\b(?:projects?|internships?)\b[^.!?\n]{0,60}\b(?:accepted|welcome|count|equivalent)\b/i.test(description),ambiguousYears:unparsedYears&&minimumYears===null,conflicting,requiredExperienceKnown:minimumYears!==null||career.level!=='unknown'}
}
