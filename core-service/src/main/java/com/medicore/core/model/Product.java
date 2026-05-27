package com.medicore.core.model;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.io.Serializable;

@Entity
@Table(name = "products")
public class Product implements Serializable {

    @Id
    private String id; // String because ecommerce frontend might use string IDs

    private String title;
    private String brand;
    private Integer rating;
    private Double price;
    private String image;

    public Product() {}

    public Product(String id, String title, String brand, Integer rating, Double price, String image) {
        this.id = id;
        this.title = title;
        this.brand = brand;
        this.rating = rating;
        this.price = price;
        this.image = image;
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getBrand() { return brand; }
    public void setBrand(String brand) { this.brand = brand; }
    public Integer getRating() { return rating; }
    public void setRating(Integer rating) { this.rating = rating; }
    public Double getPrice() { return price; }
    public void setPrice(Double price) { this.price = price; }
    public String getImage() { return image; }
    public void setImage(String image) { this.image = image; }
}
