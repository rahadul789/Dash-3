import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { EmptyStateCard } from "@/src/components/empty-state-card";
import { LocationSelectorSheet } from "@/src/components/location-selector-sheet";
import { RestaurantHeroCard } from "@/src/components/restaurant-hero-card";
import { Screen } from "@/src/components/screen";
import { SectionHeader } from "@/src/components/section-header";
import { DELIVERY_RADIUS_KM } from "@/src/config/service-area";
import {
  useCustomerDiscoveryHomeQuery,
  useCustomerFavoriteRestaurantIdsQuery,
  useNearbyRestaurantsQuery,
  useCustomerToggleFavoriteRestaurantMutation,
} from "@/src/hooks/use-customer-api";
import { useCustomerAuthStore } from "@/src/store/auth-store";
import { useBrowseHistoryStore } from "@/src/store/browse-history-store";
import { getCartItemCount, useCartStore } from "@/src/store/cart-store";
import { useIsOnline } from "@/src/hooks/use-network-status";
import { useLocationSheet } from "@/src/hooks/use-location-sheet";
import { useLocationStore } from "@/src/store/location-store";
import { palette } from "@/src/theme/palette";
import type {
  CustomerVoucherOffer,
  DiscoverableRestaurant,
} from "@/src/types/restaurant";

function formatHomeAddress(address?: string | null) {
  if (!address) return "Select your exact delivery point";

  return address
    .split(",")
    .map((part) => part.trim())
    .filter(
      (part) => part.length > 0 && part.toLowerCase() !== "mymensingh division",
    )
    .slice(0, 3)
    .join(", ");
}

function getOfferLabel(offer: CustomerVoucherOffer) {
  if (offer.type === "free_delivery") {
    return "Free delivery";
  }

  if (offer.type === "percentage" && typeof offer.discountValue === "number") {
    return `${offer.discountValue}% off`;
  }

  if (typeof offer.discountValue === "number") {
    return `Tk ${offer.discountValue} off`;
  }

  return "Offer available";
}

function buildRestaurantOfferMap(offers: CustomerVoucherOffer[]) {
  return new Map(
    offers
      .filter((offer) => offer.restaurantId)
      .map((offer) => [offer.restaurantId as string, getOfferLabel(offer)])
  );
}

function getBannerToneStyle(tone?: "sky" | "mint" | "amber" | "rose" | null) {
  switch (tone) {
    case "mint":
      return {
        shell: "#EAF9F4",
        chip: "#D7F2E8",
        title: "#156C53",
        subtitle: "#3A6A5E",
        button: "#1E7F62",
      };
    case "amber":
      return {
        shell: "#FFEAF3",
        chip: "#FFD9E8",
        title: "#A73D69",
        subtitle: "#8A5E72",
        button: "#D45487",
      };
    case "rose":
      return {
        shell: "#FFEAF1",
        chip: "#FFD7E4",
        title: "#A73D69",
        subtitle: "#8A5E72",
        button: "#D45487",
      };
    case "sky":
    default:
      return {
        shell: "#EDF4FF",
        chip: "#DDEAFF",
        title: "#355EAD",
        subtitle: "#607394",
        button: "#5D8BFF",
      };
  }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function mapRestaurantSubtitle(restaurant: DiscoverableRestaurant) {
  return [
    restaurant.cuisineTypes?.slice(0, 2).join(" • "),
    restaurant.address?.city,
  ]
    .filter(Boolean)
    .join(" • ");
}

function mapRestaurantCardSubtitle(restaurant: DiscoverableRestaurant) {
  return restaurant.cuisineTypes?.slice(0, 2).join(" • ") ?? "";
}

export default function HomeScreen() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const { isOpen, openSheet, closeSheet } = useLocationSheet();
  const customer = useCustomerAuthStore((state) => state.customer);
  const isAuthenticated = useCustomerAuthStore((state) =>
    Boolean(state.accessToken),
  );
  const selectedLocation = useLocationStore((state) => state.selectedLocation);
  const isOnline = useIsOnline();
  const addRecentVisitedRestaurant = useBrowseHistoryStore(
    (state) => state.addRecentVisitedRestaurant
  );
  const permissionGranted = useLocationStore(
    (state) => state.permissionGranted,
  );
  const cartItemCount = useCartStore((state) => getCartItemCount(state.items));

  const nearbyRestaurantsQuery = useNearbyRestaurantsQuery({
    latitude: selectedLocation?.latitude,
    longitude: selectedLocation?.longitude,
    radiusKm: DELIVERY_RADIUS_KM,
    search: searchQuery,
  });

  const homeQuery = useCustomerDiscoveryHomeQuery({
    latitude: selectedLocation?.latitude,
    longitude: selectedLocation?.longitude,
    radiusKm: DELIVERY_RADIUS_KM,
  });
  const favoriteRestaurantIdsQuery = useCustomerFavoriteRestaurantIdsQuery();
  const toggleFavoriteMutation = useCustomerToggleFavoriteRestaurantMutation();

  const isSearching = searchQuery.trim().length > 0;
  const nearbyRestaurants = useMemo(
    () => nearbyRestaurantsQuery.data ?? [],
    [nearbyRestaurantsQuery.data],
  );
  const homeFeed = homeQuery.data;
  const homeBanner = !isSearching ? (homeFeed?.homeBanner ?? null) : null;
  const activeOffers = useMemo(
    () => (!isSearching ? (homeFeed?.activeOffers ?? []) : []),
    [homeFeed?.activeOffers, isSearching]
  );
  const offerLabelByRestaurantId = useMemo(
    () => buildRestaurantOfferMap(activeOffers),
    [activeOffers]
  );
  const favoriteRestaurantIdsSet = useMemo(
    () => new Set(favoriteRestaurantIdsQuery.data ?? []),
    [favoriteRestaurantIdsQuery.data]
  );
  const favoritePendingRestaurantId = toggleFavoriteMutation.isPending
    ? toggleFavoriteMutation.variables
    : null;

  const profileInitials = useMemo(() => {
    const name = customer?.fullName?.trim() ?? "";
    const initials = name
      .split(" ")
      .filter(Boolean)
      .map((part) => part.charAt(0))
      .join("")
      .slice(0, 2)
      .toUpperCase();

    return initials || "CU";
  }, [customer?.fullName]);

  const featuredRestaurants = useMemo(() => {
    if (isSearching) return [];
    return (homeFeed?.featuredRestaurants ?? []).slice(0, 6);
  }, [homeFeed?.featuredRestaurants, isSearching]);

  const offerRestaurants = useMemo(() => {
    if (isSearching) return [];
    return (homeFeed?.restaurantsWithOffers ?? []).slice(0, 8);
  }, [homeFeed?.restaurantsWithOffers, isSearching]);
  const nearbyRestaurantsForSection = useMemo(() => {
    const featuredIds = new Set(
      featuredRestaurants.map((restaurant) => restaurant._id),
    );
    const offerIds = new Set(
      offerRestaurants.map((restaurant) => restaurant._id),
    );
    const filtered = nearbyRestaurants.filter(
      (restaurant) =>
        !featuredIds.has(restaurant._id) && !offerIds.has(restaurant._id),
    );

    return (filtered.length ? filtered : nearbyRestaurants).slice(0, 8);
  }, [featuredRestaurants, nearbyRestaurants, offerRestaurants]);

  const bannerTone = getBannerToneStyle(homeBanner?.tone ?? null);

  const goToRestaurant = (restaurant: DiscoverableRestaurant) => {
    addRecentVisitedRestaurant({
      id: restaurant._id,
      name: restaurant.name,
      subtitle: mapRestaurantCardSubtitle(restaurant),
      imageUrl: restaurant.coverImage?.url || restaurant.logo?.url || null,
      isOpen: restaurant.isOpen !== false,
      offerLabel: offerLabelByRestaurantId.get(restaurant._id) ?? null,
      distanceKm: restaurant.distanceKm,
      avgRating: restaurant.avgRating,
      reviewCount: restaurant.reviewCount,
      lowestMenuPrice: restaurant.lowestMenuPrice,
      preparationTimeMinutes: restaurant.preparationTimeMinutes,
    });

    router.push({
      pathname: "/restaurants/[restaurantId]",
      params: { restaurantId: restaurant._id },
    });
  };

  const handleToggleFavorite = async (restaurantId: string) => {
    if (!isAuthenticated) {
      router.push({
        pathname: "/sign-in",
        params: { redirectTo: "/(tabs)" },
      });
      return;
    }

    if (favoritePendingRestaurantId === restaurantId) {
      return;
    }

    try {
      await toggleFavoriteMutation.mutateAsync(restaurantId);
    } catch {
      return;
    }
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.heroOrbPrimary} />
          <View style={styles.heroOrbSecondary} />

          <View style={styles.heroTopRow}>
            <Pressable onPress={openSheet} style={styles.addressBlock}>
              <Text style={styles.addressLabel}>DELIVERY ADDRESS</Text>
              <View style={styles.addressRow}>
                <Ionicons name="location" size={16} color={palette.secondary} />
                <Text numberOfLines={1} style={styles.addressValue}>
                  {selectedLocation?.label ?? "Choose your location"}
                </Text>
                <Ionicons
                  name="chevron-down"
                  size={16}
                  color={palette.foreground}
                />
              </View>
              <Text numberOfLines={1} style={styles.addressSubtext}>
                {formatHomeAddress(selectedLocation?.address)}
              </Text>
            </Pressable>

            <View style={styles.actions}>
              <Pressable
                onPress={() => router.push("/(tabs)/cart")}
                style={styles.cartBubble}
              >
                <Ionicons
                  name="bag-handle-outline"
                  size={18}
                  color="#fff"
                />
                {cartItemCount > 0 ? (
                  <View style={styles.cartCounter}>
                    <Text style={styles.cartCounterText}>{cartItemCount}</Text>
                  </View>
                ) : null}
              </Pressable>

              <Pressable
                onPress={() => router.push("/(tabs)/profile")}
                style={[
                  styles.profileBubble,
                  customer && !customer.profileImage?.url
                    ? styles.profileBubbleSignedIn
                    : null,
                ]}
              >
                {customer?.profileImage?.url ? (
                  <Image
                    source={{ uri: customer.profileImage.url }}
                    style={styles.profileImage}
                  />
                ) : customer ? (
                  <Text style={styles.profileBubbleText}>
                    {profileInitials}
                  </Text>
                ) : (
                  <Ionicons
                    name="person-outline"
                    size={18}
                    color={palette.secondary}
                  />
                )}
              </Pressable>
            </View>
          </View>

          <View style={styles.searchBar}>
            <Ionicons name="search" size={18} color={palette.mutedForeground} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search restaurants, burgers, desserts..."
              placeholderTextColor="rgba(95, 76, 86, 0.52)"
              style={styles.searchInput}
              returnKeyType="search"
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
            />
            {searchQuery.trim().length > 0 ? (
              <Pressable
                onPress={() => setSearchQuery("")}
                style={styles.clearButton}
              >
                <Ionicons
                  name="close"
                  size={16}
                  color={palette.mutedForeground}
                />
              </Pressable>
            ) : null}
          </View>

          {homeBanner ? (
            <Pressable
              style={[styles.bannerCard, { backgroundColor: bannerTone.shell }]}
              onPress={() => router.push(homeBanner.ctaPath as never)}
            >
              <View style={styles.bannerCopy}>
                <View
                  style={[
                    styles.bannerChip,
                    { backgroundColor: bannerTone.chip },
                  ]}
                >
                  <Ionicons
                    name="sparkles-outline"
                    size={14}
                    color={bannerTone.title}
                  />
                  <Text
                    style={[styles.bannerChipText, { color: bannerTone.title }]}
                  >
                    Featured update
                  </Text>
                </View>
                <Text style={[styles.bannerTitle, { color: bannerTone.title }]}>
                  {homeBanner.title}
                </Text>
                <Text
                  style={[
                    styles.bannerSubtitle,
                    { color: bannerTone.subtitle },
                  ]}
                >
                  {homeBanner.subtitle}
                </Text>
              </View>

              <View
                style={[
                  styles.bannerButton,
                  { backgroundColor: bannerTone.button },
                ]}
              >
                <Text style={styles.bannerButtonText}>
                  {homeBanner.ctaLabel}
                </Text>
                <Ionicons name="arrow-forward" size={15} color="#fff" />
              </View>
            </Pressable>
          ) : null}

          {!isSearching && activeOffers.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.offerChipRow}
            >
              {activeOffers.slice(0, 8).map((offer) => (
                <View key={offer._id} style={styles.offerChip}>
                  <Ionicons
                    name="pricetag-outline"
                    size={14}
                    color="#FF5C93"
                  />
                  <Text numberOfLines={1} style={styles.offerChipText}>
                    {getOfferLabel(offer)}
                  </Text>
                </View>
              ))}
            </ScrollView>
          ) : null}
        </View>

        {isSearching ? (
          <View style={styles.section}>
            <View style={styles.sectionHeaderWrap}>
              <SectionHeader
                title="Search results"
                subtitle={
                  selectedLocation
                    ? `${nearbyRestaurants.length} restaurants found for "${searchQuery.trim()}"`
                    : "Choose a location first to search nearby restaurants"
                }
              />
            </View>

            {!selectedLocation ? (
              <EmptyStateCard
                title={
                  permissionGranted === false
                    ? "Location permission is needed"
                    : "Choose your location first"
                }
                description="Pick your delivery point to search restaurants that really serve your area."
                actionLabel="Choose location"
                onPress={openSheet}
              />
            ) : nearbyRestaurantsQuery.isLoading ? (
              <View style={styles.feedbackCard}>
                <ActivityIndicator size="small" color={palette.primary} />
                <Text style={styles.feedbackText}>
                  Searching restaurants...
                </Text>
              </View>
            ) : nearbyRestaurants.length > 0 ? (
              <View style={styles.verticalList}>
                {nearbyRestaurants.map((restaurant) => (
                  <RestaurantHeroCard
                    key={restaurant._id}
                    name={restaurant.name}
                    subtitle={mapRestaurantCardSubtitle(restaurant)}
                    imageUrl={
                      restaurant.coverImage?.url || restaurant.logo?.url || null
                    }
                    isOpen={restaurant.isOpen !== false}
                    distanceKm={restaurant.distanceKm}
                    avgRating={restaurant.avgRating}
                    reviewCount={restaurant.reviewCount}
                    offerLabel={offerLabelByRestaurantId.get(restaurant._id)}
                    lowestMenuPrice={restaurant.lowestMenuPrice}
                    preparationTimeMinutes={restaurant.preparationTimeMinutes}
                    isFavorite={favoriteRestaurantIdsSet.has(restaurant._id)}
                    favoriteDisabled={
                      favoritePendingRestaurantId === restaurant._id
                    }
                    onToggleFavorite={() =>
                      handleToggleFavorite(restaurant._id)
                    }
                    onPress={() => goToRestaurant(restaurant)}
                  />
                ))}
              </View>
            ) : (
              <EmptyStateCard
                title="No matching restaurants found"
                description="Try a different search or change your delivery point."
                actionLabel="Change location"
                onPress={openSheet}
              />
            )}
          </View>
        ) : (
          <>
            {featuredRestaurants.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHeaderWrap}>
                  <SectionHeader
                    title="Featured restaurants"
                    subtitle="Featured restaurants worth checking first."
                  />
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalRow}
                >
                  {featuredRestaurants.map((restaurant) => (
                    <View key={restaurant._id} style={styles.featuredCardWrap}>
                      <RestaurantHeroCard
                        name={restaurant.name}
                        subtitle={mapRestaurantCardSubtitle(restaurant)}
                        imageUrl={
                          restaurant.coverImage?.url ||
                          restaurant.logo?.url ||
                          null
                        }
                        isOpen={restaurant.isOpen !== false}
                        distanceKm={restaurant.distanceKm}
                        avgRating={restaurant.avgRating}
                        reviewCount={restaurant.reviewCount}
                        offerLabel={offerLabelByRestaurantId.get(restaurant._id)}
                        lowestMenuPrice={restaurant.lowestMenuPrice}
                        preparationTimeMinutes={
                          restaurant.preparationTimeMinutes
                        }
                        isFavorite={favoriteRestaurantIdsSet.has(restaurant._id)}
                        favoriteDisabled={
                          favoritePendingRestaurantId === restaurant._id
                        }
                        onToggleFavorite={() =>
                          handleToggleFavorite(restaurant._id)
                        }
                        onPress={() => goToRestaurant(restaurant)}
                      />
                    </View>
                  ))}
                </ScrollView>
              </View>
            ) : null}

            {offerRestaurants.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHeaderWrap}>
                  <SectionHeader
                    title="Offers for you"
                    subtitle="Restaurants with active savings right now."
                  />
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalRow}
                >
                  {offerRestaurants.map((restaurant) => (
                    <View key={restaurant._id} style={styles.featuredCardWrap}>
                      <RestaurantHeroCard
                        name={restaurant.name}
                        subtitle={mapRestaurantCardSubtitle(restaurant)}
                        imageUrl={
                          restaurant.coverImage?.url ||
                          restaurant.logo?.url ||
                          null
                        }
                        isOpen={restaurant.isOpen !== false}
                        distanceKm={restaurant.distanceKm}
                        avgRating={restaurant.avgRating}
                        reviewCount={restaurant.reviewCount}
                        offerLabel={offerLabelByRestaurantId.get(restaurant._id)}
                        lowestMenuPrice={restaurant.lowestMenuPrice}
                        preparationTimeMinutes={
                          restaurant.preparationTimeMinutes
                        }
                        isFavorite={favoriteRestaurantIdsSet.has(restaurant._id)}
                        favoriteDisabled={
                          favoritePendingRestaurantId === restaurant._id
                        }
                        onToggleFavorite={() =>
                          handleToggleFavorite(restaurant._id)
                        }
                        onPress={() => goToRestaurant(restaurant)}
                      />
                    </View>
                  ))}
                </ScrollView>
              </View>
            ) : null}

            <View style={styles.section}>
              <View style={styles.sectionHeaderWrap}>
                <SectionHeader
                  title="Nearby"
                  subtitle={
                    selectedLocation
                      ? `${nearbyRestaurants.length} restaurants around your selected pin`
                      : "Choose a location to unlock restaurants near you"
                  }
                />
              </View>

              {!selectedLocation ? (
                <EmptyStateCard
                  title={
                    permissionGranted === false
                      ? "Location permission is needed"
                      : "Choose your location first"
                  }
                  description="Pick your delivery point to unlock restaurants that really serve your area."
                  actionLabel="Choose location"
                  onPress={openSheet}
                />
              ) : nearbyRestaurantsQuery.isLoading ? (
                <View style={styles.feedbackCard}>
                  <ActivityIndicator size="small" color={palette.primary} />
                  <Text style={styles.feedbackText}>
                    Loading nearby restaurants...
                  </Text>
                </View>
              ) : nearbyRestaurantsQuery.isError ? (
                isOnline ? (
                  <EmptyStateCard
                    title="We could not load nearby restaurants"
                    description="Please try again after a moment. Your selected location is still saved."
                    actionLabel="Try again"
                    onPress={() => nearbyRestaurantsQuery.refetch()}
                  />
                ) : (
                  <EmptyStateCard
                    title="Nearby restaurants are unavailable offline"
                    description="Check your internet connection to refresh restaurants that serve your selected area."
                  />
                )
            ) : nearbyRestaurantsForSection.length > 0 ? (
                <>
                  <View style={styles.verticalList}>
                    {nearbyRestaurantsForSection.map((restaurant) => (
                      <RestaurantHeroCard
                        key={restaurant._id}
                        name={restaurant.name}
                        subtitle={mapRestaurantCardSubtitle(restaurant)}
                        imageUrl={
                          restaurant.coverImage?.url ||
                          restaurant.logo?.url ||
                          null
                        }
                        isOpen={restaurant.isOpen !== false}
                        distanceKm={restaurant.distanceKm}
                        avgRating={restaurant.avgRating}
                        reviewCount={restaurant.reviewCount}
                        offerLabel={offerLabelByRestaurantId.get(restaurant._id)}
                        lowestMenuPrice={restaurant.lowestMenuPrice}
                        preparationTimeMinutes={
                          restaurant.preparationTimeMinutes
                        }
                        isFavorite={favoriteRestaurantIdsSet.has(restaurant._id)}
                        favoriteDisabled={
                          favoritePendingRestaurantId === restaurant._id
                        }
                        onToggleFavorite={() =>
                          handleToggleFavorite(restaurant._id)
                        }
                        onPress={() => goToRestaurant(restaurant)}
                      />
                    ))}
                  </View>

                  <Pressable
                    style={styles.browseAllButton}
                    onPress={() => router.push("/(tabs)/browse")}
                  >
                    <Text style={styles.browseAllButtonText}>
                      Browse all restaurants
                    </Text>
                    <Ionicons
                      name="arrow-forward"
                      size={16}
                      color={palette.foreground}
                    />
                  </Pressable>
                </>
              ) : (
                <EmptyStateCard
                  title={
                    isOnline
                      ? "No nearby restaurants yet"
                      : "Nearby restaurants are unavailable offline"
                  }
                  description={
                    isOnline
                      ? "We could not find any active restaurant inside your delivery area right now."
                      : "Check your internet connection to load restaurants for your selected delivery area."
                  }
                  actionLabel={isOnline ? "Change location" : undefined}
                  onPress={isOnline ? openSheet : undefined}
                />
              )}
            </View>
          </>
        )}
      </ScrollView>

      <LocationSelectorSheet visible={isOpen} onClose={closeSheet} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 52,
  },
  hero: {
    overflow: "hidden",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 18,
    backgroundColor: palette.heroBackground,
    borderBottomLeftRadius: 34,
    borderBottomRightRadius: 34,
    gap: 10,
  },
  heroOrbPrimary: {
    position: "absolute",
    top: -90,
    right: -20,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: palette.heroOrbPrimary,
  },
  heroOrbSecondary: {
    position: "absolute",
    bottom: -80,
    left: -50,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: palette.heroOrbSecondary,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  addressBlock: {
    flex: 1,
    gap: 2,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: "rgba(255,250,244,0.82)",
  },
  addressLabel: {
    fontSize: 8,
    lineHeight: 13,
    fontWeight: "700",
    color: palette.heroAccentText,
  },
  addressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  addressValue: {
    flex: 1,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "700",
    color: palette.foreground,
  },
  addressSubtext: {
    paddingLeft: 22,
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "600",
    color: palette.mutedForeground,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  cartBubble: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  cartCounter: {
    position: "absolute",
    top: 2,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 999,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.foreground,
  },
  cartCounterText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "800",
    color: palette.surface,
  },
  profileBubble: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FFF2D9",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#F3D797",
  },
  profileBubbleSignedIn: {
    backgroundColor: "#EAF2FF",
    borderColor: "#CFE0FF",
  },
  profileBubbleText: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "800",
    color: palette.sky,
  },
  profileImage: {
    width: "100%",
    height: "100%",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 19,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#F1E4DA",
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "600",
    color: palette.foreground,
    paddingVertical: 0,
  },
  clearButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF1D9",
  },
  bannerCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 24,
  },
  bannerCopy: {
    flex: 1,
    gap: 6,
  },
  bannerChip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
  },
  bannerChipText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
  },
  bannerTitle: {
    fontSize: 18,
    lineHeight: 23,
    fontWeight: "800",
  },
  bannerSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  bannerButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 999,
  },
  bannerButtonText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
    color: "#fff",
  },
  offerChipRow: {
    paddingRight: 10,
    gap: 8,
  },
  offerChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "#FFF1F6",
  },
  offerChipText: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "800",
    color: "#B23B70",
  },
  section: {
    paddingTop: 22,
    gap: 14,
  },
  sectionHeaderWrap: {
    paddingHorizontal: 20,
  },
  horizontalRow: {
    paddingLeft: 20,
    paddingRight: 10,
    gap: 14,
  },
  featuredCardWrap: {
    width: 286,
  },
  verticalList: {
    paddingHorizontal: 20,
    gap: 16,
  },
  feedbackCard: {
    marginHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 22,
    backgroundColor: palette.surface,
  },
  feedbackText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    color: palette.mutedForeground,
  },
  browseAllButton: {
    marginHorizontal: 20,
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderRadius: 20,
    backgroundColor: palette.surface,
  },
  browseAllButtonText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
    color: palette.foreground,
  },
});
