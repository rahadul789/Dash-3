export type DiscoverableRestaurant = {
  _id: string;
  name: string;
  slug: string;
  isOpen?: boolean;
  description?: string;
  cuisineTypes?: string[];
  tags?: string[];
  logo?: {
    url?: string;
  };
  coverImage?: {
    url?: string;
  };
  address?: {
    address?: string;
    city?: string;
  };
  location?: {
    latitude?: number | null;
    longitude?: number | null;
  };
  discovery?: {
    featuredSortOrder?: number;
  };
  preparationTimeMinutes?: number | null;
  lowestMenuPrice?: number | null;
  distanceKm?: number | null;
  avgRating?: number | null;
  reviewCount?: number;
};

export type CustomerRestaurantCategory = {
  _id: string;
  name: string;
  slug: string;
  description?: string;
  displayOrder?: number;
};

export type CustomerMenuVariantOption = {
  label: string;
  priceDelta: number;
};

export type CustomerMenuVariantGroup = {
  name: string;
  minSelect?: number;
  maxSelect?: number;
  options: CustomerMenuVariantOption[];
};

export type CustomerMenuAddOnOption = {
  label: string;
  price: number;
};

export type CustomerMenuAddOnGroup = {
  name: string;
  minSelect?: number;
  maxSelect?: number;
  options: CustomerMenuAddOnOption[];
};

export type CustomerRestaurantMenuItem = {
  _id: string;
  categoryId: string;
  name: string;
  slug: string;
  description?: string;
  images?: { url?: string }[];
  basePrice: number;
  kind?: "simple" | "variant";
  availability?: "available" | "unavailable";
  isPopular?: boolean;
  variants?: CustomerMenuVariantGroup[];
  addOnGroups?: CustomerMenuAddOnGroup[];
};

export type CustomerVoucherOffer = {
  _id: string;
  restaurantId?: string;
  name: string;
  mode?: "auto" | "coupon";
  type?: "flat" | "percentage" | "free_delivery";
  code?: string;
  discountValue?: number;
  minimumOrderAmount?: number;
  maximumDiscountAmount?: number;
};

export type CustomerHomeBanner = {
  isActive: boolean;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaPath: string;
  tone: "sky" | "mint" | "amber" | "rose";
};

export type CustomerDiscoveryHome = {
  homeBanner: CustomerHomeBanner | null;
  featuredRestaurants: DiscoverableRestaurant[];
  restaurantsWithOffers: DiscoverableRestaurant[];
  activeOffers: CustomerVoucherOffer[];
};

export type CustomerRestaurantDetails = {
  restaurant: DiscoverableRestaurant;
  categories: CustomerRestaurantCategory[];
  menuItems: CustomerRestaurantMenuItem[];
  activeOffers: CustomerVoucherOffer[];
  recentReviews: {
    id: string;
    rating: number;
    comment?: string;
    createdAt?: string;
    customerName?: string;
    ownerReply?: {
      message: string;
      createdAt?: string | null;
      updatedAt?: string | null;
    } | null;
  }[];
};
