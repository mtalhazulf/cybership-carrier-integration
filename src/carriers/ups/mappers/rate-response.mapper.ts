import type { RateQuote, Surcharge } from '../../../domain/models/index.js';
import type {
  UpsRateResponse,
  UpsRatedShipment,
  UpsItemizedCharge,
} from '../types/ups-api.types.js';
import { CarrierError } from '../../../domain/errors/carrier-error.js';

// UPS service code → human-readable name
const SERVICE_NAMES: Record<string, string> = {
  '01': 'UPS Next Day Air',
  '02': 'UPS 2nd Day Air',
  '03': 'UPS Ground',
  '07': 'UPS Worldwide Express',
  '08': 'UPS Worldwide Expedited',
  '11': 'UPS Standard',
  '12': 'UPS 3 Day Select',
  '13': 'UPS Next Day Air Saver',
  '14': 'UPS Next Day Air Early AM',
  '54': 'UPS Worldwide Express Plus',
  '59': 'UPS 2nd Day Air AM',
  '65': 'UPS Saver',
};

export function mapRateResponse(raw: UpsRateResponse): RateQuote[] {
  const rateResponse = raw?.RateResponse;
  if (!rateResponse) {
    throw new CarrierError({
      type: 'PARSE_ERROR',
      message: 'UPS response missing RateResponse envelope',
      carrier: 'ups',
      details: raw,
      retryable: false,
    });
  }

  // UPS returns a single object when there's one result,
  // or an array when there are multiple (Shop mode).
  const shipments = Array.isArray(rateResponse.RatedShipment)
    ? rateResponse.RatedShipment
    : [rateResponse.RatedShipment];

  if (!shipments.length) {
    throw new CarrierError({
      type: 'PARSE_ERROR',
      message: 'UPS response contains no rated shipments',
      carrier: 'ups',
      details: raw,
      retryable: false,
    });
  }

  return shipments.map(mapRatedShipment);
}

function mapRatedShipment(shipment: UpsRatedShipment): RateQuote {
  const serviceCode = shipment.Service.Code;

  return {
    carrier: 'ups',
    serviceCode,
    serviceName:
      SERVICE_NAMES[serviceCode] ??
      shipment.Service.Description ??
      `UPS Service ${serviceCode}`,
    totalCharges: parseFloat(shipment.TotalCharges.MonetaryValue),
    currency: shipment.TotalCharges.CurrencyCode,
    billingWeight: parseFloat(shipment.BillingWeight.Weight),
    billingWeightUnit: shipment.BillingWeight.UnitOfMeasurement.Code,
    transitDays: shipment.GuaranteedDelivery?.BusinessDaysInTransit
      ? parseInt(shipment.GuaranteedDelivery.BusinessDaysInTransit, 10)
      : null,
    guaranteedDelivery: !!shipment.GuaranteedDelivery?.BusinessDaysInTransit,
    surcharges: mapSurcharges(shipment.ItemizedCharges),
  };
}

function mapSurcharges(
  charges: UpsItemizedCharge | UpsItemizedCharge[] | undefined,
): Surcharge[] {
  if (!charges) return [];

  const chargeArray = Array.isArray(charges) ? charges : [charges];

  return chargeArray.map((charge) => ({
    code: charge.Code,
    description: charge.Description ?? '',
    amount: parseFloat(charge.MonetaryValue),
    currency: charge.CurrencyCode,
  }));
}
