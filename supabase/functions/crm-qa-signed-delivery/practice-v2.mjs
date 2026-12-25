// Versioned, non-binding practice terms. Do not substitute the unapproved actual contract.
export const versionV2='qa-agreement-rehearsal-v2';
export const sectionsV2=Object.freeze([
 ['Parties & Scope of Service','This is a practice agreement, not a contract. Lakache Auto and QA Test Customer are participating in a synthetic vehicle acquisition and export rehearsal only.'],
 ['Vehicle Specification & Approved Bid Limit','The quotation is synthetic and not issued. No vehicle is reserved or purchased. The vehicle price and costs shown are practice figures, not authority to buy or bid.'],
 ['Payment Stages & Cleared USD Wire Policy','No money is due. A real purchase requires an issued quotation, an approved agreement and cleared required funds. Payment stages are illustrations only.'],
 ['Ocean Shipping & Transportation','Container shipping is the standard. The shipping method and amount shown are staff-prepared practice figures. Customers cannot select or change shipping here. Any real material changes must be communicated before proceeding. No shipping is booked.'],
 ['Cancellation, Failed Bid & Refund Schedule','Final cancellation and refund terms must be provided in the real agreement before commitment. No cancellation fee or refund is payable in this rehearsal.'],
 ['Import Eligibility & Age-Limit Compliance','Destination vehicle eligibility and import obligations must be reviewed before a real purchase. No eligibility determination is made by this rehearsal.'],
 ['Export Title, Bill of Lading & Destination Port Charges','No export or shipping documents exist for this rehearsal. Destination customs, duties, clearing and port charges are excluded from the quoted practice costs.'],
 ['Governing Law, Disputes & Electronic Notice','The real governing law, dispute and notice provisions require approval. This rehearsal creates no legal obligations.'],
 ['Electronic Signature & Acknowledgment','Typing QA Test Customer and confirming records a test signature and receipt for this exact practice text. It is not a real signature, binding acceptance, purchase or payment authorization.']
]);
export const termsV2=sectionsV2.map(([title,text],i)=>`${i+1}. ${title}\n${text}`).join('\n\n');
