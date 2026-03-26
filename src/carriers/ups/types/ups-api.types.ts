export interface UpsOAuthResponse {
  token_type: string;
  issued_at: string;
  client_id: string;
  access_token: string;
  expires_in: string;
  status: string;
}

export interface UpsRateRequest {
  RateRequest: {
    Request: {
      SubVersion?: string;
      RequestOption: 'Rate' | 'Shop' | 'Ratetimeintransit' | 'Shoptimeintransit';
      TransactionReference?: {
        CustomerContext?: string;
      };
    };
    Shipment: {
      Shipper: UpsShipper;
      ShipTo: UpsShipTarget;
      ShipFrom: UpsShipTarget;
      Service?: {
        Code: string;
        Description?: string;
      };
      Package: UpsPackage[];
      ShipmentRatingOptions?: {
        NegotiatedRatesIndicator?: string;
      };
    };
  };
}

export interface UpsShipper {
  Name: string;
  ShipperNumber: string;
  Address: UpsAddress;
}

export interface UpsShipTarget {
  Name: string;
  Address: UpsAddress;
}

export interface UpsAddress {
  AddressLine: string[];
  City: string;
  StateProvinceCode?: string;
  PostalCode: string;
  CountryCode: string;
  ResidentialAddressIndicator?: string;
}

export interface UpsPackage {
  PackagingType: {
    Code: string;
    Description?: string;
  };
  Dimensions: {
    UnitOfMeasurement: { Code: 'IN' | 'CM' };
    Length: string;
    Width: string;
    Height: string;
  };
  PackageWeight: {
    UnitOfMeasurement: { Code: 'LBS' | 'KGS' };
    Weight: string;
  };
}

export interface UpsRateResponse {
  RateResponse: {
    Response: {
      ResponseStatus: {
        Code: string;
        Description: string;
      };
      Alert?: UpsAlert[];
      TransactionReference?: {
        CustomerContext?: string;
      };
    };
    RatedShipment: UpsRatedShipment | UpsRatedShipment[];
  };
}

export interface UpsRatedShipment {
  Service: {
    Code: string;
    Description?: string;
  };
  RatedShipmentAlert?: UpsAlert[];
  BillingWeight: {
    UnitOfMeasurement: {
      Code: string;
      Description?: string;
    };
    Weight: string;
  };
  TransportationCharges: UpsCharge;
  ServiceOptionsCharges: UpsCharge;
  TotalCharges: UpsCharge;
  GuaranteedDelivery?: {
    BusinessDaysInTransit?: string;
    DeliveryByTime?: string;
  };
  ItemizedCharges?: UpsItemizedCharge | UpsItemizedCharge[];
  NegotiatedRateCharges?: {
    TotalCharge: UpsCharge;
  };
}

export interface UpsCharge {
  CurrencyCode: string;
  MonetaryValue: string;
}

export interface UpsItemizedCharge {
  Code: string;
  Description?: string;
  CurrencyCode: string;
  MonetaryValue: string;
}

export interface UpsAlert {
  Code: string;
  Description: string;
}

export interface UpsErrorResponse {
  response?: {
    errors: Array<{
      code: string;
      message: string;
    }>;
  };
}
