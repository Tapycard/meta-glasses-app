import axios from "axios";

export const getHumanReadableAddress = async ({ latitude, longitude }) => {
  try {
    const resp = await axios.get(
      `https://nominatim.openstreetmap.org/reverse`,
      {
        params: {
          lat: latitude,
          lon: longitude,
          format: "json",
          "accept-language": "ar",
        },
        headers: {
          "User-Agent": "YourAppName", // Required by OSM Nominatim usage policy
        },
      }
    );

    if (!resp.data || !resp.data.display_name) {
      return "موقع غير معروف";
    }

    return resp.data.display_name;
  } catch (error) {
    console.error("Error getting address:", error);
    return "موقع غير معروف";
  }
};

export const getRoute = async (startLoc, destinationLoc) => {
  try {
    const resp = await axios.get(
      "https://router.project-osrm.org/route/v1/driving/" +
        `${startLoc.longitude},${startLoc.latitude};${destinationLoc.longitude},${destinationLoc.latitude}`,
      {
        params: {
          overview: "full",
          geometries: "polyline",
          steps: true,
        },
      }
    );

    const route = resp.data.routes[0];
    const decodedPolyline = decode(route.geometry);

    let coords = decodedPolyline.map((point) => ({
      latitude: point[0],
      longitude: point[1],
    }));

    return coords;
  } catch (error) {
    console.error("Error getting route:", error);
    return error;
  }
};

// Helper function to decode polyline
function decode(str, precision = 5) {
  let index = 0,
    lat = 0,
    lng = 0,
    coordinates = [],
    shift = 0,
    result = 0,
    byte = null,
    latitude_change,
    longitude_change,
    factor = Math.pow(10, precision || 5);

  while (index < str.length) {
    byte = null;
    shift = 0;
    result = 0;

    do {
      byte = str.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    latitude_change = result & 1 ? ~(result >> 1) : result >> 1;

    shift = result = 0;

    do {
      byte = str.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    longitude_change = result & 1 ? ~(result >> 1) : result >> 1;

    lat += latitude_change;
    lng += longitude_change;

    coordinates.push([lat / factor, lng / factor]);
  }

  return coordinates;
}

export const createLocationUrl = (locations) => {
  // OpenStreetMap static map URL using OpenStreetMap's tile server
  const center = `${locations[0].latitude},${locations[0].longitude}`;
  const zoom = 15;
  const width = 400;
  const height = 400;

  // Using a free static map service (you might want to use a different provider)
  return `https://staticmap.openstreetmap.de/staticmap.php?center=${center}&zoom=${zoom}&size=${width}x${height}&markers=${locations
    .map((loc) => `${loc.latitude},${loc.longitude}`)
    .join("|")}`;
};
