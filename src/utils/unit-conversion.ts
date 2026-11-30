export const pixelRegex = /([\d.]+)px/i;
export const percentageRegex = /([\d.]+)%/i;
export const pointRegex = /([\d.]+)pt/i;
export const cmRegex = /([\d.]+)cm/i;
export const inchRegex = /([\d.]+)in/i;

export const pixelToEMU = (pixelValue: number): number => Math.round(pixelValue * 9525);

export const EMUToPixel = (EMUValue: number): number => Math.round(EMUValue / 9525);

export const TWIPToEMU = (TWIPValue: number): number => Math.round(TWIPValue * 635);

export const EMUToTWIP = (EMUValue: number): number => Math.round(EMUValue / 635);

export const pointToTWIP = (pointValue: number): number => Math.round(pointValue * 20);

export const TWIPToPoint = (TWIPValue: number): number => Math.round(TWIPValue / 20);

export const pointToHIP = (pointValue: number): number => Math.round(pointValue * 2);

export const HIPToPoint = (HIPValue: number): number => Math.round(HIPValue / 2);

export const HIPToTWIP = (HIPValue: number): number => Math.round(HIPValue * 10);

export const TWIPToHIP = (TWIPValue: number): number => Math.round(TWIPValue / 10);

export const pixelToTWIP = (pixelValue: number): number => EMUToTWIP(pixelToEMU(pixelValue));

export const TWIPToPixel = (TWIPValue: number): number => EMUToPixel(TWIPToEMU(TWIPValue));

// Composite conversions use the exact factor and round once, at the end;
// rounding in between (e.g. to whole points) lost precision.
// 1px = 3/4 pt = 1.5 half-points = 15 twips = 6 eighths of a point.
export const pixelToHIP = (pixelValue: number): number => Math.round(pixelValue * 1.5);

export const HIPToPixel = (HIPValue: number): number => EMUToPixel(TWIPToEMU(HIPToTWIP(HIPValue)));

export const inchToPoint = (inchValue: number): number => Math.round(inchValue * 72);

export const inchToTWIP = (inchValue: number): number => Math.round(inchValue * 1440);

export const cmToInch = (cmValue: number): number => cmValue * 0.3937008;

export const cmToTWIP = (cmValue: number): number => Math.round((cmValue / 2.54) * 1440);

export const pixelToPoint = (pixelValue: number): number => HIPToPoint(pixelToHIP(pixelValue));

export const pointToPixel = (pointValue: number): number => HIPToPixel(pointToHIP(pointValue));

export const EIPToPoint = (EIPValue: number): number => Math.round(EIPValue / 8);

export const pointToEIP = (PointValue: number): number => Math.round(PointValue * 8);

export const pixelToEIP = (pixelValue: number): number => Math.round(pixelValue * 6);

export const EIPToPixel = (EIPValue: number): number => pointToPixel(EIPToPoint(EIPValue));
