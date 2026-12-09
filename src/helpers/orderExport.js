const EXPORT_FORMAT = 'munchmetrics-order-export';
const EXPORT_VERSION = 1;

export async function readOrderExport(file) {
  const payload = JSON.parse(await file.text());

  if (
    payload?.format !== EXPORT_FORMAT ||
    payload?.version !== EXPORT_VERSION ||
    !payload?.data ||
    !Array.isArray(payload.data.zomatoOrders) ||
    !Array.isArray(payload.data.swiggyOrders)
  ) {
    throw new Error('Choose a Munchmetrics orders JSON export.');
  }

  const validOrders = (orders) =>
    orders.every(
      (order) => order && typeof order === 'object' && !Array.isArray(order)
    );

  if (
    !validOrders(payload.data.zomatoOrders) ||
    !validOrders(payload.data.swiggyOrders)
  ) {
    throw new Error('The export contains an invalid order list.');
  }

  return payload.data;
}
