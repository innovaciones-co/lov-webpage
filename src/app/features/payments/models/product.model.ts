import { Plan } from '../../plans/models/plan.model';

// Base abstract product class
export abstract class Product {
    constructor(
        public id: string,
        public name: string,
        public description: string,
        public basePrice: number,
        public totalPrice: number,
        public totalTax: number,
        public productType: ProductType,
        public imageUrl?: string
    ) { }

    // Abstract methods that must be implemented by subclasses
    abstract getDisplayName(): string;
    abstract getDisplayDescription(): string;
    abstract getDisplayPrice(): string;
    abstract getSummaryView(): ProductSummaryView;
    abstract getProductType(): ProductType;
}

// Product types enum
export enum ProductType {
    BUNDLE = 'BUNDLE',
    TOPUP = 'TOPUP',
    PLAN = 'PLAN',
    SIM = 'SIM'
}

// Interface for summary view data
export interface ProductSummaryView {
    title: string;
    subtitle?: string;
    price: string;
    details: ProductSummaryDetailView[];
    imageUrl?: string;
    type: ProductType;
}

export interface ProductSummaryDetailView {
    name: string;
    description?: string | null;
    measure?: string;
}

// Plan Product implementation
export class PlanProduct extends Product {
    constructor(
        id: string,
        name: string,
        description: string,
        basePrice: number,
        totalPrice: number,
        totalTax: number,
        public plan: Plan,
        productType: ProductType,
        imageUrl?: string
    ) {
        super(id, name, description, basePrice, totalPrice, totalTax, productType, imageUrl);
    }

    getDisplayName(): string {
        return this.plan.name;
    }

    getDisplayDescription(): string {
        console.log('Plan description:', this.plan.description);
        return this.plan.description || this.description;
    }

    getDisplayPrice(): string {
        return `$${this.totalPrice.toLocaleString()} COP`;
    }

    getSummaryView(): ProductSummaryView {
        const mainFeatures = this.plan.features
            //.filter(f => f.mainFeature || f.isMainFeature)
            .map(f => ({
                name: f.name,
                description: f.description,
                measure: f.measure,
            }));

        return {
            title: this.getDisplayName(),
            subtitle: `Plan ${this.plan.validity} días`,
            price: this.getDisplayPrice(),
            details: mainFeatures.length > 0 ? mainFeatures : [{ name: this.getDisplayDescription() }],
            imageUrl: this.plan.image || this.imageUrl,
            type: ProductType.BUNDLE
        };
    }

    getProductType(): ProductType {
        return this.productType;
    }
}

// Recharge Product implementation
export class RechargeProduct extends Product {
    constructor(
        id: string,
        name: string,
        description: string,
        basePrice: number,
        totalPrice: number = basePrice,
        totalTax: number = 0.15 * basePrice,
        imageUrl?: string,
        productType = ProductType.TOPUP
    ) {
        super(id, name, description, basePrice, totalPrice, totalTax, productType, imageUrl);
    }

    getDisplayName(): string {
        return this.name ?? `Recarga $${this.totalPrice.toLocaleString()}`;
    }

    getDisplayDescription(): string {
        return this.description ?? `Recarga de saldo por $${this.totalPrice.toLocaleString()} COP`;
    }

    getDisplayPrice(): string {
        return `$${this.totalPrice.toLocaleString()} COP`;
    }

    getSummaryView(): ProductSummaryView {
        return {
            title: this.getDisplayName(),
            subtitle: this.getDisplayDescription(),
            price: this.getDisplayPrice(),
            details: [
                {
                    name: 'Saldo a recargar',
                    description: `$${this.totalPrice.toLocaleString()} COP`,
                },
                {
                    name: 'Número a recargar',
                    description: this.id,
                },
                {
                    name: 'Disponible inmediatamente después del pago',
                },
            ],
            imageUrl: this.imageUrl,
            type: ProductType.TOPUP
        };
    }

    getProductType(): ProductType {
        return ProductType.TOPUP;
    }
}
