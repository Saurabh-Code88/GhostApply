// Greenhouse legacy rows remain readable. Other providers require an owned,
// canonical source relationship and adapter-produced original evidence.
export const visibleJob = `(j.source='greenhouse' OR (j.source IN ('lever','ashby')
 AND j.providerjobid IS NOT NULL AND j.documenthash IS NOT NULL
 AND j.locationeligibility<>'other' AND j.rolecategory<>'unknown'
 AND j.providermetadata->>'hostedUrl' IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.company_sources cs WHERE cs.id=j.companysourceid
   AND cs.userid=j.userid AND cs.provider=j.source AND cs.region=j.providerregion AND cs.boardtoken=j.boardtoken)))
 AND j.availability NOT IN ('missing','closed')`
export const applicationLink = `coalesce(j.applicationurl,j.providermetadata->>'hostedUrl',j.url)`
export const hostedLink = `coalesce(j.providermetadata->>'hostedUrl',j.url)`
export const workplace = `coalesce(j.providermetadata->'location'->>'workplaceType','unknown')`
export const visibleJobWhere = {source:{in:['greenhouse','lever','ashby']},availability:{notIn:['missing','closed']}}
