// The mule-ring check: how many different senders paid one receiver since a
// time given as a parameter. The window is computed in Python, never in the
// query, so the same query works for any window.
MATCH (sender:Party)-[:SENT_FUNDS_TO]->(receiver:Party {id: $receiverId})
MATCH (payment:Payment {payeeId: $receiverId, payerId: sender.id})
WHERE payment.createdAt >= $since
WITH collect(DISTINCT sender.id) AS senders
RETURN size(senders) AS distinctSenders
