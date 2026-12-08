// Same numbers as the pricing card on the home page.
const SERVICE_FEE  = 100;   // helper service fee
const PER_KM       = 15;    // distance fee per km
const PLATFORM_FEE = 10;
const TRANSPORT = { walking: 0, rickshaw: 60, cng: 120, motorcycle: 50 };

function defaultVehicle(km) {
  return km <= 1 ? 'walking' : km <= 4 ? 'rickshaw' : 'motorcycle';
}

function quote({ km, vehicle, shopping = 0 }) {
  if (!(vehicle in TRANSPORT)) vehicle = defaultVehicle(km);
  const distance  = Math.round(km * PER_KM);
  const transport = TRANSPORT[vehicle];
  return {
    vehicle,
    shopping,
    service: SERVICE_FEE,
    distance,
    transport,
    platform: PLATFORM_FEE,
    helperEarning: SERVICE_FEE + distance,           // transport is a pass-through, not earnings
    total: shopping + SERVICE_FEE + distance + transport + PLATFORM_FEE
  };
}

module.exports = { quote, TRANSPORT };
