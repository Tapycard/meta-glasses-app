import { useEffect, useState } from "react";
import * as Location from "expo-location";
import usePermission from "./usePermission";

const useLocation = () => {
  const [initialRegion, setInitialRegion] = useState(null);
  const [isPending, setIsPending] = useState(false);
  const hasLocatePermissions = usePermission();

  useEffect(() => {
    let isMounted = true;

    const getLocation = async () => {
      setIsPending(true);
      try {
        if (hasLocatePermissions) {
          const location = await Location.getCurrentPositionAsync();
          if (isMounted) {
            setInitialRegion({
              latitude: location.coords.latitude,
              longitude: location.coords.longitude,
              latitudeDelta: 0.0922,
              longitudeDelta: 0.0421,
            });
          }
        }
      } catch (e) {
        console.warn("Error getting location:", e);
      } finally {
        if (isMounted) {
          setIsPending(false);
        }
      }
    };

    getLocation();

    return () => {
      isMounted = false;
    };
  }, [hasLocatePermissions]);

  return { initialRegion, isPending, hasLocatePermissions };
};

export default useLocation;
