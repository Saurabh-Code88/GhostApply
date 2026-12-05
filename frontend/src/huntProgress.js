export const activeHunt=status=>['queued','running','cancelling'].includes(status)
export const nextHuntPoll=(status,reads)=>activeHunt(status)&&reads<190?5000:null
