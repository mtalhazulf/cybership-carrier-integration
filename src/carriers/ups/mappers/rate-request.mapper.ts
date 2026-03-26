import type { RateRequest, Address, Package } from '../../../domain/models/index.js';
import type {
  UpsRateRequest,
  UpsAddress,
  UpsPackage,
  UpsShipper,
  UpsShipTarget,
} from '../types/ups-api.types.js';

export function mapRateRequest(
  request: RateRequest,
  accountNumber: string,
): UpsRateRequest {
  // If a specific service code is provided, use "Rate" mode.
  // Otherwise, use "Shop" to get rates for all services.
  const requestOption = request.serviceCode ? 'Rate' : 'Shop';

  return {
    RateRequest: {
      Request: {
        SubVersion: '2403',
        RequestOption: requestOption,
        TransactionReference: {
          CustomerContext: request.referenceId ?? '',
        },
      },
      Shipment: {
        Shipper: mapShipper(request.origin, accountNumber),
        ShipTo: mapShipTarget(request.destination),
        ShipFrom: mapShipTarget(request.origin),
        ...(request.serviceCode
          ? { Service: { Code: request.serviceCode } }
          : {}),
        Package: request.packages.map(mapPackage),
      },
    },
  };
}

function mapShipper(address: Address, accountNumber: string): UpsShipper {
  return {
    Name: address.name ?? address.company ?? 'Shipper',
    ShipperNumber: accountNumber,
    Address: mapAddress(address),
  };
}

function mapShipTarget(address: Address): UpsShipTarget {
  return {
    Name: address.name ?? address.company ?? 'Recipient',
    Address: mapAddress(address),
  };
}

function mapAddress(address: Address): UpsAddress {
  return {
    AddressLine: address.addressLines,
    City: address.city,
    ...(address.stateProvince
      ? { StateProvinceCode: address.stateProvince }
      : {}),
    PostalCode: address.postalCode,
    CountryCode: address.countryCode,
    ...(address.isResidential
      ? { ResidentialAddressIndicator: 'Y' }
      : {}),
  };
}

function mapPackage(pkg: Package): UpsPackage {
  return {
    PackagingType: {
      Code: pkg.packagingType,
      Description: 'Customer Supplied Package',
    },
    Dimensions: {
      UnitOfMeasurement: { Code: pkg.dimensions.unit },
      Length: pkg.dimensions.length.toString(),
      Width: pkg.dimensions.width.toString(),
      Height: pkg.dimensions.height.toString(),
    },
    PackageWeight: {
      UnitOfMeasurement: { Code: pkg.weightUnit },
      Weight: pkg.weight.toString(),
    },
  };
}
