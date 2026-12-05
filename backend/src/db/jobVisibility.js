// Greenhouse legacy rows remain readable. Other providers require an owned,
// canonical source relationship and adapter-produced original evidence.
export const visibleJob = `(j.source='greenhouse' OR (j.source IN ('lever','ashby','smartrecruiters','custom')
 AND j.providerjobid IS NOT NULL AND j.documenthash IS NOT NULL
 AND j.locationeligibility<>'other' AND j.rolecategory<>'unknown'
 AND j.providermetadata->>'hostedUrl' IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.company_sources cs WHERE cs.id=j.companysourceid
   AND cs.userid=j.userid AND cs.provider=j.source AND cs.region=j.providerregion AND cs.boardtoken=j.boardtoken)))
 AND j.availability NOT IN ('missing','closed')`
// Greenhouse's documented absolute_url is its application page (including v3
// rows). Other providers' optional apply URLs must remain unknown when absent.
export const applicationLink = `CASE WHEN j.source='greenhouse' THEN coalesce(j.applicationurl,j.url) ELSE j.applicationurl END`
export const hostedLink = `coalesce(j.providermetadata->>'hostedUrl',j.url)`
export const workplace = `coalesce(j.providermetadata->'location'->>'workplaceType','unknown')`
export const visibleJobWhere = {source:{in:['greenhouse','lever','ashby','smartrecruiters','custom']},availability:{notIn:['missing','closed']}}
